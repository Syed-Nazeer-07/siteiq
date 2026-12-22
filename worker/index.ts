import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getBrowserProvider } from "../src/lib/browser";
import { executeCompetitorSnapshotJob } from "../src/lib/competitors/runner";
import { getDb, isSupabaseConfigured, type TestRunRecord, type WebsiteSnapshotRecord } from "../src/lib/db";
import { runMonitoringCheck } from "../src/lib/monitoring/checker";

function loadEnvLocal(): void {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  try {
    const content = fs.readFileSync(envPath, "utf8");
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      if (process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore unreadable .env.local
  }
}

loadEnvLocal();

const WORKER_ID = `siteiq-worker-${crypto.randomBytes(3).toString("hex")}`;
const POLL_MS = Math.max(400, Number(process.env.SITEIQ_WORKER_POLL_MS ?? 1000));
const MAX_CONCURRENT = Math.max(1, Number(process.env.SITEIQ_MAX_CONCURRENT_JOBS ?? 2));
const RUN_ONCE = process.argv.includes("--once") || process.env.SITEIQ_WORKER_ONCE === "1";
const LEASE_SECONDS = 60;

let running = true;
const inFlight = new Set<Promise<void>>();

async function sendHeartbeat() {
  try {
    const db = getDb();
    await db.upsertWorkerHeartbeat({
      worker_id: WORKER_ID,
      provider: process.env.SITEIQ_BROWSER_PROVIDER ?? "playwright",
      status: running ? "online" : "stopping",
      active_jobs: inFlight.size,
      metadata_json: {
        pid: process.pid,
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
        maxConcurrent: MAX_CONCURRENT,
      },
    });
  } catch (err) {
    console.error("[worker] heartbeat error:", err);
  }
}

async function runTestJob(run: TestRunRecord): Promise<void> {
  const db = getDb();
  const timeoutMs = Math.max(
    5000,
    run.timeout_ms || Number(process.env.SITEIQ_RUN_TIMEOUT_MS ?? 120_000)
  );
  console.log(
    `[worker] Claimed test_run ${run.id} (attempt ${run.attempt_count}/${
      run.max_retries + 1
    }, timeout=${timeoutMs}ms, mode=${run.mode}) -> ${run.target_url}`
  );

  const abortController = new AbortController();
  const leaseTimer = setInterval(() => {
    void db.renewRunLease(run.id, LEASE_SECONDS).catch(() => {});
  }, 15_000);

  let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

  try {
    const website = await db.getWebsite(run.workspace_id, run.website_id);
    if (!website) {
      await db.updateTestRun(run.id, {
        status: "failed",
        lease_expires_at: null,
        current_action: "Website record missing",
        summary: "Target website no longer exists in workspace.",
        completed_at: new Date().toISOString(),
      });
      return;
    }

    const testCases = run.suite_id
      ? await db.listTestCases(run.workspace_id, run.suite_id)
      : [];

    const provider = getBrowserProvider(run.provider);
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(() => {
        abortController.abort();
        reject(new Error(`Execution timeout exceeded (${timeoutMs}ms)`));
      }, timeoutMs);
    });

    const result = await Promise.race([
      provider.executeTestRun({
        run,
        website,
        testCases,
        abortSignal: abortController.signal,
      }),
      timeoutPromise,
    ]);

    await db.updateTestRun(run.id, { lease_expires_at: null });
    console.log(
      `[worker] Finished test_run ${run.id}: status=${result.status} score=${result.healthScore}`
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unhandled worker failure";
    console.error(`[worker] Error in test_run ${run.id}:`, msg);

    const latest = await db.getTestRunByIdUnsafe(run.id);
    if (latest && latest.attempt_count <= latest.max_retries && !msg.includes("timeout")) {
      const requeued = await db.requeueRunForRetry(run.id, msg);
      if (requeued) {
        console.log(`[worker] Re-queued test_run ${run.id} for automatic retry.`);
        return;
      }
    }

    await db.updateTestRun(run.id, {
      status: "failed",
      lease_expires_at: null,
      current_action: msg.includes("timeout") ? "Execution timed out" : "Worker error",
      summary: msg,
      completed_at: new Date().toISOString(),
    });
  } finally {
    clearInterval(leaseTimer);
    if (timeoutHandle) clearTimeout(timeoutHandle);
  }
}

async function runSnapshotJob(snap: WebsiteSnapshotRecord): Promise<void> {
  const db = getDb();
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
  }
}

function trackJob(promise: Promise<void>) {
  const tracked = promise.finally(() => {
    inFlight.delete(tracked);
    void sendHeartbeat();
  });
  inFlight.add(tracked);
  void sendHeartbeat();
}

async function recoverAndMonitorTick(tickCount: number): Promise<void> {
  const db = getDb();
  if (tickCount === 1 || tickCount % 25 === 0) {
    const rec = await db.recoverStaleRuns();
    if (rec.requeued > 0 || rec.failed > 0) {
      console.log(
        `[worker] Crash recovery sweep: re-queued=${rec.requeued}, failed=${rec.failed}`
      );
    }
  }

  if (tickCount === 1 || tickCount % 6 === 0) {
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
}

async function main() {
  console.log(
    `[worker] SiteIQ browser worker started (${WORKER_ID}, backend=${
      isSupabaseConfigured() ? "supabase" : "sqlite"
    }, concurrency=${MAX_CONCURRENT}, poll=${POLL_MS}ms, once=${RUN_ONCE})`
  );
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
      tickCount += 1;
      await recoverAndMonitorTick(tickCount);

      const db = getDb();
      let claimedAny = false;

      while (running && inFlight.size < MAX_CONCURRENT) {
        const run = await db.claimNextQueuedTestRun(WORKER_ID, LEASE_SECONDS);
        if (run) {
          claimedAny = true;
          trackJob(runTestJob(run));
          continue;
        }
        const snap = await db.claimNextQueuedSnapshot(WORKER_ID, LEASE_SECONDS);
        if (snap) {
          claimedAny = true;
          trackJob(runSnapshotJob(snap));
          continue;
        }
        break;
      }

      if (RUN_ONCE) {
        if (inFlight.size > 0) {
          await Promise.allSettled(Array.from(inFlight));
          continue;
        }
        if (!claimedAny) {
          running = false;
          break;
        }
      }

      if (!claimedAny || inFlight.size >= MAX_CONCURRENT) {
        await new Promise((r) => setTimeout(r, POLL_MS));
      }
    } catch (err) {
      console.error("[worker] Loop error:", err);
      if (RUN_ONCE) {
        running = false;
        break;
      }
      await new Promise((r) => setTimeout(r, POLL_MS));
    }
  }

  clearInterval(heartbeatTimer);
  clearInterval(retentionTimer);
  await sendHeartbeat();
  if (inFlight.size > 0) {
    await Promise.race([
      Promise.allSettled(Array.from(inFlight)),
      new Promise((r) => setTimeout(r, 5000)),
    ]);
  }
  console.log("[worker] Shutdown complete.");
}

process.on("SIGINT", () => {
  running = false;
});
process.on("SIGTERM", () => {
  running = false;
});

void main();
