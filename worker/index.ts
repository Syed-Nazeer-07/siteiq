import crypto from "node:crypto";
import { getBrowserProvider } from "../src/lib/browser";
import { executeCompetitorSnapshotJob } from "../src/lib/competitors/runner";
import { getDb } from "../src/lib/db";
import { runMonitoringCheck } from "../src/lib/monitoring/checker";

const WORKER_ID = `siteiq-worker-${crypto.randomBytes(3).toString("hex")}`;
const POLL_MS = Math.max(500, Number(process.env.SITEIQ_WORKER_POLL_MS ?? 1200));
const MAX_CONCURRENT = Math.max(1, Number(process.env.SITEIQ_MAX_CONCURRENT_JOBS ?? 2));

let running = true;
let activeJobs = 0;

async function sendHeartbeat() {
  try {
    const db = getDb();
    await db.upsertWorkerHeartbeat({
      worker_id: WORKER_ID,
      provider: process.env.SITEIQ_BROWSER_PROVIDER ?? "playwright",
      status: running ? "online" : "stopping",
      active_jobs: activeJobs,
      metadata_json: {
        pid: process.pid,
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
      },
    });
  } catch (err) {
    console.error("[worker] heartbeat error:", err);
  }
}

async function processNextRun(): Promise<boolean> {
  if (activeJobs >= MAX_CONCURRENT) return false;
  const db = getDb();
  const run = await db.claimNextQueuedTestRun();
  if (!run) return false;

  activeJobs += 1;
  void sendHeartbeat();
  console.log(`[worker] Claimed test_run ${run.id} (${run.mode}) -> ${run.target_url}`);

  try {
    const website = await db.getWebsite(run.workspace_id, run.website_id);
    if (!website) {
      await db.updateTestRun(run.id, {
        status: "failed",
        current_action: "Website record missing",
        summary: "Target website no longer exists in workspace.",
        completed_at: new Date().toISOString(),
      });
      return true;
    }

    const testCases = run.suite_id
      ? await db.listTestCases(run.workspace_id, run.suite_id)
      : [];

    const provider = getBrowserProvider(run.provider);
    const result = await provider.executeTestRun({
      run,
      website,
      testCases,
    });
    console.log(
      `[worker] Finished test_run ${run.id}: status=${result.status} score=${result.healthScore}`
    );
  } catch (err) {
    console.error(`[worker] Unhandled error in test_run ${run.id}:`, err);
    await db.updateTestRun(run.id, {
      status: "failed",
      current_action: "Worker error",
      summary: err instanceof Error ? err.message : "Unhandled worker failure",
      completed_at: new Date().toISOString(),
    });
  } finally {
    activeJobs = Math.max(0, activeJobs - 1);
    void sendHeartbeat();
  }
  return true;
}

async function processNextSnapshot(): Promise<boolean> {
  if (activeJobs >= MAX_CONCURRENT) return false;
  const db = getDb();
  const snap = await db.claimNextQueuedSnapshot();
  if (!snap) return false;

  // Mark as processing atomically so another loop won't pick it twice
  const claimed = await db.updateWebsiteSnapshot(snap.id, {
    captured_at: new Date().toISOString(),
    title: "Capturing snapshot...",
  });
  if (!claimed) return false;

  activeJobs += 1;
  void sendHeartbeat();
  console.log(`[worker] Capturing competitor snapshot ${snap.id} -> ${snap.url}`);

  try {
    await executeCompetitorSnapshotJob(snap);
    console.log(`[worker] Finished snapshot ${snap.id}`);
  } catch (err) {
    console.error(`[worker] Snapshot error ${snap.id}:`, err);
    await db.updateWebsiteSnapshot(snap.id, {
      status: "failed",
      raw_text: err instanceof Error ? err.message : "Snapshot worker failure",
    });
  } finally {
    activeJobs = Math.max(0, activeJobs - 1);
    void sendHeartbeat();
  }
  return true;
}

async function processDueMonitors(): Promise<void> {
  const db = getDb();
  const due = await db.listDueMonitoringConfigs(new Date().toISOString());
  for (const cfg of due) {
    if (!running) break;
    try {
      console.log(`[worker] Running due monitor ${cfg.id} (${cfg.check_type}): ${cfg.name}`);
      await runMonitoringCheck(cfg);
    } catch (err) {
      console.error(`[worker] Monitor check failed ${cfg.id}:`, err);
    }
  }
}

async function main() {
  console.log(`[worker] SiteIQ browser worker started (${WORKER_ID}, poll=${POLL_MS}ms)`);
  await sendHeartbeat();

  const heartbeatTimer = setInterval(() => {
    void sendHeartbeat();
  }, 4000);

  const retentionTimer = setInterval(() => {
    void getDb()
      .cleanupExpiredArtifacts()
      .catch(() => {});
  }, 3600_000);

  let tickCount = 0;
  while (running) {
    try {
      const didRun = await processNextRun();
      const didSnap = await processNextSnapshot();
      tickCount += 1;
      if (tickCount % 5 === 0) {
        await processDueMonitors();
      }
      if (!didRun && !didSnap) {
        await new Promise((r) => setTimeout(r, POLL_MS));
      }
    } catch (err) {
      console.error("[worker] Loop error:", err);
      await new Promise((r) => setTimeout(r, POLL_MS));
    }
  }

  clearInterval(heartbeatTimer);
  clearInterval(retentionTimer);
  console.log("[worker] Shutdown complete.");
}

process.on("SIGINT", () => {
  running = false;
});
process.on("SIGTERM", () => {
  running = false;
});

void main();
