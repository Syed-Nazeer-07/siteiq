import crypto from "node:crypto";
import { getDb } from "@/lib/db";
import { runMonitoringCheck } from "@/lib/monitoring/checker";
import { dueCutoff } from "@/lib/monitoring/schedule";
import { runSnapshotJob, runTestJob } from "./execute";
import { runsInline } from "./mode";

/** Leave headroom under the 300s function limit set by the routes that call this. */
const BUDGET_MS = 285_000;
const MIN_JOB_MS = 45_000;
const MAX_MONITORS_PER_PASS = 5;

/** Runs queued tests, snapshots and due monitors inside the current process. */
export async function drainQueue(): Promise<{ runs: number; snapshots: number; monitors: number }> {
  const done = { runs: 0, snapshots: 0, monitors: 0 };
  if (!runsInline()) return done;

  const db = getDb();
  const started = Date.now();
  const remaining = () => BUDGET_MS - (Date.now() - started);
  const workerId = `inline-${crypto.randomBytes(3).toString("hex")}`;

  await db.recoverStaleRuns();

  while (remaining() > MIN_JOB_MS) {
    const run = await db.claimNextQueuedTestRun(workerId, 60);
    if (run) {
      await runTestJob(run, remaining() - 10_000);
      done.runs += 1;
      continue;
    }
    const snapshot = await db.claimNextQueuedSnapshot(workerId, 60);
    if (!snapshot) break;
    await runSnapshotJob(snapshot);
    done.snapshots += 1;
  }

  while (done.monitors < MAX_MONITORS_PER_PASS && remaining() >= MIN_JOB_MS) {
    const config = await db.claimDueMonitoringConfig(dueCutoff());
    if (!config) break;
    try {
      await runMonitoringCheck(config);
    } catch (err) {
      console.error(`[jobs] Monitor check failed ${config.id}:`, err);
    }
    done.monitors += 1;
  }

  return done;
}
