import { getBrowserProvider } from "@/lib/browser";
import { executeCompetitorSnapshotJob } from "@/lib/competitors/runner";
import { getDb, type TestRunRecord, type WebsiteSnapshotRecord } from "@/lib/db";

const LEASE_SECONDS = 60;

export async function runTestJob(run: TestRunRecord, maxMs = Infinity): Promise<void> {
  const db = getDb();
  const timeoutMs = Math.min(
    maxMs,
    Math.max(5000, run.timeout_ms || Number(process.env.SITEIQ_RUN_TIMEOUT_MS ?? 240_000))
  );
  console.log(
    `[jobs] Claimed test_run ${run.id} (attempt ${run.attempt_count}/${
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
        // The limit actually in force, so the crawl can finish inside it.
        run: { ...run, timeout_ms: timeoutMs },
        website,
        testCases,
        abortSignal: abortController.signal,
      }),
      timeoutPromise,
    ]);

    await db.updateTestRun(run.id, { lease_expires_at: null });
    console.log(
      `[jobs] Finished test_run ${run.id}: status=${result.status} score=${result.healthScore}`
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unhandled worker failure";
    console.error(`[jobs] Error in test_run ${run.id}:`, msg);

    const latest = await db.getTestRunByIdUnsafe(run.id);
    if (latest && latest.attempt_count <= latest.max_retries && !msg.includes("timeout")) {
      const requeued = await db.requeueRunForRetry(run.id, msg);
      if (requeued) {
        console.log(`[jobs] Re-queued test_run ${run.id} for automatic retry.`);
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

export async function runSnapshotJob(snap: WebsiteSnapshotRecord): Promise<void> {
  const db = getDb();
  console.log(`[jobs] Capturing competitor snapshot ${snap.id} -> ${snap.url}`);
  try {
    await executeCompetitorSnapshotJob(snap);
    console.log(`[jobs] Finished snapshot ${snap.id}`);
  } catch (err) {
    console.error(`[jobs] Snapshot error ${snap.id}:`, err);
    await db.updateWebsiteSnapshot(snap.id, {
      status: "failed",
      raw_text: err instanceof Error ? err.message : "Snapshot worker failure",
    });
  }
}
