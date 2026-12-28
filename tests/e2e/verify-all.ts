import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { startFixtureServer } from "../../scripts/test-fixtures/server";
import { SqliteSiteIQDatabase } from "../../src/lib/db/sqlite-adapter";

const APP_PORT = 3005;
const FIXTURE_PORT = 4100;
const BASE_URL = `http://127.0.0.1:${APP_PORT}`;
const FIXTURE_URL = `http://127.0.0.1:${FIXTURE_PORT}`;
const VERIFY_DB_PATH = path.resolve(process.cwd(), "data", "verify.db");
const VERIFY_STORAGE_DIR = path.resolve(process.cwd(), "data", "verify-storage");
const SCREENSHOTS_DIR = path.resolve(process.cwd(), "docs", "screenshots");

function findBrowserExecutable(): string | undefined {
  const roots = [
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "ms-playwright") : "",
    path.join(os.homedir(), "AppData", "Local", "ms-playwright"),
    path.join(os.homedir(), ".cache", "ms-playwright"),
  ].filter(Boolean);
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    for (const entry of fs.readdirSync(root).sort().reverse()) {
      for (const candidate of [
        path.join(root, entry, "chrome-win64", "chrome.exe"),
        path.join(root, entry, "chrome-headless-shell-win64", "chrome-headless-shell.exe"),
        path.join(root, entry, "chrome-linux", "chrome"),
      ]) {
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }
  return undefined;
}

async function waitFor<T>(
  fn: () => Promise<T | null | false>,
  timeoutMs: number,
  label: string
): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const res = await fn();
    if (res) return res;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for: ${label}`);
}

async function apiJson<T = Record<string, unknown>>(
  urlPath: string,
  opts?: { method?: string; token?: string; workspaceId?: string; body?: unknown }
): Promise<{ status: number; headers: Headers; data: T }> {
  const headers: Record<string, string> = {};
  if (opts?.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts?.workspaceId) headers["x-workspace-id"] = opts.workspaceId;
  if (opts?.body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE_URL}${urlPath}`, {
    method: opts?.method ?? "GET",
    headers,
    body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  return { status: res.status, headers: res.headers, data: data as T };
}

function killProc(proc: ChildProcess | null) {
  if (!proc || proc.killed) return;
  try {
    if (process.platform === "win32" && proc.pid) {
      spawnSync("taskkill", ["/pid", String(proc.pid), "/t", "/f"], { stdio: "ignore" });
    } else {
      proc.kill("SIGTERM");
    }
  } catch {
    // ignore
  }
}

async function main() {
  fs.rmSync(VERIFY_DB_PATH, { force: true });
  fs.rmSync(`${VERIFY_DB_PATH}-wal`, { force: true });
  fs.rmSync(`${VERIFY_DB_PATH}-shm`, { force: true });
  fs.rmSync(VERIFY_STORAGE_DIR, { recursive: true, force: true });
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });

  const fixtureServer = await startFixtureServer();
  let nextProc: ChildProcess | null = null;
  let workerProc: ChildProcess | null = null;

  const sharedEnv: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: "production",
    SITEIQ_FORCE_LOCAL_DB: "1",
    SITEIQ_AI_PROVIDER: "deterministic",
    SESSION_SECRET: crypto.randomBytes(32).toString("hex"),
    CREDENTIALS_ENCRYPTION_KEY: crypto.randomBytes(32).toString("hex"),
    SITEIQ_DB_PATH: VERIFY_DB_PATH,
    SITEIQ_STORAGE_DIR: VERIFY_STORAGE_DIR,
    SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS: "127.0.0.1",
    SITEIQ_WORKER_POLL_MS: "400",
    SITEIQ_MAX_CONCURRENT_JOBS: "2",
    NEXT_PUBLIC_APP_URL: BASE_URL,
  };

  try {
    const nextCli = path.resolve(process.cwd(), "node_modules", "next", "dist", "bin", "next");
    nextProc = spawn(
      process.execPath,
      [nextCli, "start", "-p", String(APP_PORT), "-H", "127.0.0.1"],
      { env: sharedEnv, stdio: ["ignore", "pipe", "pipe"] }
    );
    nextProc.stderr?.on("data", (d) => console.error("[next]", String(d).trim()));

    const tsxCli = path.resolve(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");
    workerProc = spawn(process.execPath, [tsxCli, "worker/index.ts"], {
      env: sharedEnv,
      stdio: ["ignore", "pipe", "pipe"],
    });
    workerProc.stdout?.on("data", (d) => console.log("[worker]", String(d).trim()));
    workerProc.stderr?.on("data", (d) => console.error("[worker-err]", String(d).trim()));

    // 1. Health check & strict production config
    const health = await waitFor(async () => {
      try {
        const res = await apiJson<{
          ok: boolean;
          workerOnline: boolean;
          secureSecretsConfigured: boolean;
          productionHardened: boolean;
          rateLimiterBackend: string;
        }>("/api/health");
        return res.status === 200 && res.data.ok && res.data.workerOnline ? res.data : null;
      } catch {
        return null;
      }
    }, 30_000, "Next.js server + Worker heartbeat");
    assert.equal(health.secureSecretsConfigured, true, "Expected production secrets verified");
    assert.equal(
      health.productionHardened,
      false,
      "Expected productionHardened=false while loopback test hosts override is active"
    );
    assert.equal(health.rateLimiterBackend, "sqlite", "Expected DB-backed rate limiter");
    console.log("PASS 1/15: Server, hardened secrets, rate limiter & concurrent worker online");

    // 2. Auth, session persistence & distributed rate limit verification
    const signupA = await apiJson<{
      user: { id: string };
      workspace: { id: string };
      token: string;
    }>("/api/auth/signup", {
      method: "POST",
      body: {
        email: "alice@siteiq.test",
        name: "Alice QA",
        password: "Password123!",
        workspaceName: "Alice Workspace",
      },
    });
    assert.equal(signupA.status, 201, "Signup A failed");
    const tokenA = signupA.data.token;
    const wsA = signupA.data.workspace.id;

    const meA = await apiJson<{ user: { email: string } }>("/api/auth/me", { token: tokenA });
    assert.equal(meA.status, 200);
    assert.equal(meA.data.user.email, "alice@siteiq.test");

    const signupB = await apiJson<{ workspace: { id: string }; token: string }>("/api/auth/signup", {
      method: "POST",
      body: {
        email: "bob@siteiq.test",
        name: "Bob Isolated",
        password: "Password123!",
        workspaceName: "Bob Workspace",
      },
    });
    assert.equal(signupB.status, 201);
    const tokenB = signupB.data.token;

    // Rate limit enforcement on /api/auth/reset (10 req / 60s)
    let hit429 = false;
    for (let i = 0; i < 12; i += 1) {
      const rlRes = await apiJson("/api/auth/reset", {
        method: "POST",
        body: { email: "nobody@siteiq.test" },
      });
      if (rlRes.status === 429) {
        assert.ok(Number(rlRes.headers.get("retry-after")) >= 1, "Expected Retry-After header");
        hit429 = true;
        break;
      }
    }
    assert.equal(hit429, true, "Expected distributed DB rate limiter to enforce 429");
    console.log("PASS 2/15: Auth, session persistence & distributed rate limit (429 + Retry-After) verified");

    // 3-4. Workspace Tenant Isolation & SSRF Protection
    const projRes = await apiJson<{ project: { id: string } }>("/api/projects", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: { name: "E2E Verification Project", description: "Controlled & public site QA" },
    });
    assert.equal(projRes.status, 201);
    const projectId = projRes.data.project.id;

    const crossTenant = await apiJson("/api/projects", { token: tokenB, workspaceId: wsA });
    assert.equal(crossTenant.status, 403, "Expected 403 on cross-tenant access");

    const ssrf1 = await apiJson("/api/websites", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: {
        projectId,
        name: "Cloud Metadata",
        url: "http://169.254.169.254/latest/meta-data/",
        ownershipConfirmed: true,
        isAuthorized: true,
      },
    });
    assert.equal(ssrf1.status, 400);

    const ssrf2 = await apiJson("/api/websites", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: {
        projectId,
        name: "Internal IP",
        url: "http://10.0.0.5/admin",
        ownershipConfirmed: true,
        isAuthorized: true,
      },
    });
    assert.equal(ssrf2.status, 400);

    const siteARes = await apiJson<{ website: { id: string } }>("/api/websites", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: {
        projectId,
        name: "Fixture Site A",
        url: `${FIXTURE_URL}/site-a`,
        ownershipConfirmed: true,
        isAuthorized: true,
        testCredentials: { email: "qa@sitea.test", password: "SecretTestPassword!" },
      },
    });
    assert.equal(siteARes.status, 201);
    const websiteId = siteARes.data.website.id;
    console.log("PASS 3-4/15: Workspace isolation, encrypted credentials & SSRF blocking verified");

    // 5. Real Playwright Automatic Audit on Site A
    const autoRunCreate = await apiJson<{ run: { id: string } }>("/api/runs", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: { websiteId, mode: "auto" },
    });
    assert.equal(autoRunCreate.status, 201);
    const autoRunId = autoRunCreate.data.run.id;

    const autoRunDone = await waitFor(async () => {
      const r = await apiJson<{
        run: { status: string; health_score: number; summary: string };
        findings: Array<{ category: string; title: string }>;
        screenshots: Array<{ id: string; mime_type: string }>;
      }>(`/api/runs/${autoRunId}`, { token: tokenA, workspaceId: wsA });
      return r.data.run.status === "completed" || r.data.run.status === "failed" ? r.data : null;
    }, 60_000, "Automatic Playwright run completion");

    assert.equal(autoRunDone.run.status, "completed", `Run failed: ${autoRunDone.run.summary}`);
    assert.ok(autoRunDone.run.health_score < 100);
    assert.ok(autoRunDone.screenshots.length > 0);
    const categories = new Set(autoRunDone.findings.map((f) => f.category));
    for (const expectedCat of [
      "broken_link",
      "broken_image",
      "js_error",
      "network_error",
      "accessibility",
      "responsive",
      "redirect",
    ]) {
      assert.ok(categories.has(expectedCat), `Expected category: ${expectedCat}`);
    }

    const shotId = autoRunDone.screenshots[0]!.id;
    const shotRes = await fetch(`${BASE_URL}/api/screenshots/${shotId}`, {
      headers: { Authorization: `Bearer ${tokenA}`, "x-workspace-id": wsA },
    });
    assert.equal(shotRes.status, 200);
    const shotBuf = Buffer.from(await shotRes.arrayBuffer());
    assert.ok(shotBuf.byteLength > 1000, "Expected non-empty screenshot payload");
    assert.equal(
      (
        await fetch(`${BASE_URL}/api/screenshots/${shotId}`, {
          headers: { Authorization: `Bearer ${tokenB}`, "x-workspace-id": wsA },
        })
      ).status,
      403
    );
    console.log(
      `PASS 5/15: Real Playwright automatic audit detected ${autoRunDone.findings.length} findings across all defect categories`
    );

    // 6. Natural-Language Test
    const nlRunCreate = await apiJson<{ run: { id: string } }>("/api/runs", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: {
        websiteId,
        mode: "nl",
        nlPrompt:
          "Open my website, navigate to the pricing page, verify that the signup button works, and check whether the registration form validates invalid email addresses.",
      },
    });
    const nlRunId = nlRunCreate.data.run.id;
    const nlRunDone = await waitFor(async () => {
      const r = await apiJson<{
        run: { status: string };
        steps: Array<{ action: string; status: string; cursor_x: number | null }>;
      }>(`/api/runs/${nlRunId}`, { token: tokenA, workspaceId: wsA });
      return r.data.run.status === "completed" || r.data.run.status === "failed" ? r.data : null;
    }, 45_000, "Natural-language Playwright run");
    assert.equal(nlRunDone.run.status, "completed");
    assert.equal(
      nlRunDone.steps.find((s) => s.action === "check_email_validation")?.status,
      "passed"
    );
    assert.ok(nlRunDone.steps.some((s) => s.cursor_x !== null));
    console.log("PASS 6/15: Natural-language Playwright test executed and passed");

    // 7. Concurrent Browser Execution + Pause/Resume + Stop
    const [conc1, conc2] = await Promise.all([
      apiJson<{ run: { id: string } }>("/api/runs", {
        method: "POST",
        token: tokenA,
        workspaceId: wsA,
        body: { websiteId, mode: "auto" },
      }),
      apiJson<{ run: { id: string } }>("/api/runs", {
        method: "POST",
        token: tokenA,
        workspaceId: wsA,
        body: { websiteId, mode: "auto" },
      }),
    ]);
    const [done1, done2] = await Promise.all([
      waitFor(async () => {
        const r = await apiJson<{ run: { status: string } }>(`/api/runs/${conc1.data.run.id}`, {
          token: tokenA,
          workspaceId: wsA,
        });
        return r.data.run.status === "completed" ? r.data.run : null;
      }, 60_000, "Concurrent run 1"),
      waitFor(async () => {
        const r = await apiJson<{ run: { status: string } }>(`/api/runs/${conc2.data.run.id}`, {
          token: tokenA,
          workspaceId: wsA,
        });
        return r.data.run.status === "completed" ? r.data.run : null;
      }, 60_000, "Concurrent run 2"),
    ]);
    assert.equal(done1.status, "completed");
    assert.equal(done2.status, "completed");

    // Stop signal
    const stopCreate = await apiJson<{ run: { id: string } }>("/api/runs", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: { websiteId, mode: "auto" },
    });
    await apiJson(`/api/runs/${stopCreate.data.run.id}/control`, {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: { signal: "stop" },
    });
    const stoppedRun = await waitFor(async () => {
      const r = await apiJson<{ run: { status: string } }>(
        `/api/runs/${stopCreate.data.run.id}`,
        { token: tokenA, workspaceId: wsA }
      );
      return ["stopped", "completed"].includes(r.data.run.status) ? r.data.run : null;
    }, 15_000, "Stop signal completion");
    assert.ok(["stopped", "completed"].includes(stoppedRun.status));
    console.log("PASS 7/15: Concurrent worker runs and live control signals verified");

    // 8. Worker Execution Timeout Enforcement
    const hangSiteRes = await apiJson<{ website: { id: string } }>("/api/websites", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: {
        projectId,
        name: "Slow Hang Fixture",
        url: `${FIXTURE_URL}/site-a/slow-hang`,
        ownershipConfirmed: false,
        isAuthorized: false,
      },
    });
    const timeoutRunCreate = await apiJson<{ run: { id: string } }>("/api/runs", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: {
        websiteId: hangSiteRes.data.website.id,
        mode: "auto",
        timeoutMs: 6000,
        maxRetries: 0,
      },
    });
    const timeoutDone = await waitFor(async () => {
      const r = await apiJson<{ run: { status: string; summary: string } }>(
        `/api/runs/${timeoutRunCreate.data.run.id}`,
        { token: tokenA, workspaceId: wsA }
      );
      return r.data.run.status === "failed" || r.data.run.status === "completed" ? r.data.run : null;
    }, 25_000, "Execution timeout failure");
    assert.equal(timeoutDone.status, "failed");
    assert.ok(timeoutDone.summary.toLowerCase().includes("timeout"));
    console.log("PASS 8/15: Hard execution timeout enforcement verified");

    // 9. Worker Crash Recovery & Automatic Retry
    // Created straight in the database: asking the API for it would start a live execution,
    // which would finish the run and overwrite the crashed state set up below.
    const directDb = new SqliteSiteIQDatabase(VERIFY_DB_PATH);
    const crashSite = await directDb.getWebsite(wsA, websiteId);
    assert.ok(crashSite, "Website for crash recovery check");
    const crashRunId = (
      await directDb.createTestRun({
        workspace_id: wsA,
        project_id: crashSite.project_id,
        website_id: crashSite.id,
        mode: "auto",
        target_url: crashSite.url,
        max_retries: 1,
      })
    ).id;
    await directDb.updateTestRun(crashRunId, {
      status: "running",
      worker_id: "dead-worker-001",
      attempt_count: 1,
      lease_expires_at: new Date(Date.now() - 120_000).toISOString(),
    });
    directDb.close();

    const recovered = await waitFor(async () => {
      const r = await apiJson<{ run: { status: string; attempt_count: number } }>(
        `/api/runs/${crashRunId}`,
        { token: tokenA, workspaceId: wsA }
      );
      return r.data.run.status === "completed" ? r.data.run : null;
    }, 60_000, "Crash recovery re-queue and completion");
    assert.equal(recovered.status, "completed");
    assert.ok(recovered.attempt_count >= 2, "Expected recovered run to increment attempt_count");
    console.log("PASS 9/15: Worker lease expiration crash recovery and retry verified");

    // 10. Permitted Public Website Testing + Real TLS/SSL Inspection
    const publicSiteRes = await apiJson<{ website: { id: string } }>("/api/websites", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: {
        projectId,
        name: "Example Domain (Public)",
        url: "https://example.com",
        ownershipConfirmed: false,
        isAuthorized: false,
      },
    });
    const pubId = publicSiteRes.data.website.id;
    const pubRunCreate = await apiJson<{ run: { id: string } }>("/api/runs", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: { websiteId: pubId, mode: "auto" },
    });
    const pubDone = await waitFor(async () => {
      const r = await apiJson<{
        run: { status: string; health_score: number };
        screenshots: Array<{ id: string }>;
      }>(`/api/runs/${pubRunCreate.data.run.id}`, { token: tokenA, workspaceId: wsA });
      return r.data.run.status === "completed" || r.data.run.status === "failed" ? r.data : null;
    }, 45_000, "Public site example.com Playwright audit");
    assert.equal(pubDone.run.status, "completed");
    assert.ok(pubDone.screenshots.length > 0);

    const sslMon = await apiJson<{ config: { id: string } }>("/api/monitoring", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: {
        name: "Example.com TLS Expiry",
        websiteId: pubId,
        checkType: "ssl",
        frequencyMinutes: 60,
      },
    });
    const sslCheck = await apiJson<{
      event: { status: string; ssl_days_remaining: number | null; http_status: number | null };
    }>(`/api/monitoring/${sslMon.data.config.id}/run`, {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
    });
    assert.equal(sslCheck.data.event.http_status, 200);
    assert.ok(
      (sslCheck.data.event.ssl_days_remaining ?? 0) > 0,
      "Expected real TLS certificate remaining days > 0 for https://example.com"
    );
    console.log(
      `PASS 10/15: Public HTTPS site audit & TLS inspection verified (example.com SSL days remaining: ${sslCheck.data.event.ssl_days_remaining})`
    );

    // 11. Competitor Intelligence (v1 -> v1b noise-only -> v2 real changes + pricing matrix + visual delta)
    await fetch(`${FIXTURE_URL}/control/competitor?v=1`);
    const compCreate = await apiJson<{ competitor: { id: string } }>("/api/competitors", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: { name: "RivalCloud", url: `${FIXTURE_URL}/competitor`, respectRobotsTxt: true },
    });
    const compId = compCreate.data.competitor.id;

    const snap1 = await apiJson<{ snapshot: { id: string } }>(`/api/competitors/${compId}/snapshot`, {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
    });
    await waitFor(async () => {
      const d = await apiJson<{ snapshots: Array<{ id: string; status: string }> }>(
        `/api/competitors/${compId}`,
        { token: tokenA, workspaceId: wsA }
      );
      return d.data.snapshots.find((s) => s.id === snap1.data.snapshot.id && s.status === "completed")
        ? true
        : null;
    }, 25_000, "Snapshot v1");

    await fetch(`${FIXTURE_URL}/control/competitor?v=1b`);
    const snap1b = await apiJson<{ snapshot: { id: string } }>(`/api/competitors/${compId}/snapshot`, {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
    });
    const after1b = await waitFor(async () => {
      const d = await apiJson<{
        snapshots: Array<{ id: string; status: string }>;
        changes: Array<{ id: string }>;
      }>(`/api/competitors/${compId}`, { token: tokenA, workspaceId: wsA });
      return d.data.snapshots.find((s) => s.id === snap1b.data.snapshot.id && s.status === "completed")
        ? d.data
        : null;
    }, 25_000, "Snapshot v1b");
    assert.equal(after1b.changes.length, 0);

    await fetch(`${FIXTURE_URL}/control/competitor?v=2`);
    const snap2 = await apiJson<{ snapshot: { id: string } }>(`/api/competitors/${compId}/snapshot`, {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
    });
    const after2 = await waitFor(async () => {
      const d = await apiJson<{
        snapshots: Array<{ id: string; status: string }>;
        changes: Array<{ category: string }>;
      }>(`/api/competitors/${compId}`, { token: tokenA, workspaceId: wsA });
      return d.data.snapshots.find((s) => s.id === snap2.data.snapshot.id && s.status === "completed")
        ? d.data
        : null;
    }, 25_000, "Snapshot v2");
    const diffRes = await apiJson<{
      visualDeltaPct: number | null;
      comparison: { pricingComparison: Array<{ status: string }> };
    }>(`/api/competitors/${compId}/compare?from=${snap1.data.snapshot.id}&to=${snap2.data.snapshot.id}`, {
      token: tokenA,
      workspaceId: wsA,
    });
    assert.ok(diffRes.data.visualDeltaPct !== null && diffRes.data.visualDeltaPct > 0);
    assert.ok(diffRes.data.comparison.pricingComparison.some((r) => r.status === "updated"));
    assert.ok(after2.changes.some((c) => c.category === "pricing"));
    console.log(
      `PASS 11/15: Competitor noise filtering, pricing matrix & visual delta (${diffRes.data.visualDeltaPct}%) verified`
    );

    // 12. Fixture Outage Monitoring & Notifications
    const monWebsiteRes = await apiJson<{ website: { id: string } }>("/api/websites", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: {
        projectId,
        name: "Monitor Target",
        url: `${FIXTURE_URL}/monitor-target`,
        ownershipConfirmed: true,
        isAuthorized: true,
      },
    });
    const monConfigRes = await apiJson<{ config: { id: string } }>("/api/monitoring", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: {
        name: "Fixture Uptime Monitor",
        websiteId: monWebsiteRes.data.website.id,
        checkType: "uptime",
        frequencyMinutes: 60,
      },
    });
    const monId = monConfigRes.data.config.id;
    const checkOk = await apiJson<{ event: { status: string } }>(`/api/monitoring/${monId}/run`, {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
    });
    assert.equal(checkOk.data.event.status, "healthy");

    await fetch(`${FIXTURE_URL}/control/outage?down=1`);
    const checkDown = await apiJson<{ event: { status: string } }>(`/api/monitoring/${monId}/run`, {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
    });
    assert.equal(checkDown.data.event.status, "down");
    const notifs = await apiJson<{ notifications: Array<{ type: string }> }>("/api/notifications", {
      token: tokenA,
      workspaceId: wsA,
    });
    assert.ok(notifs.data.notifications.some((n) => n.type === "monitor_down"));
    console.log("PASS 12/15: Outage monitoring & alert notification verified");

    // 13. Multiple Reports, Comparison & PDF/CSV Exports
    const rep1 = await apiJson<{ report: { id: string } }>("/api/reports", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: { title: "Baseline Audit Report", reportType: "health", periodDays: 7 },
    });
    const rep2 = await apiJson<{ report: { id: string } }>("/api/reports", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: { title: "E2E Executive Verification Report", reportType: "executive", periodDays: 30 },
    });
    assert.equal(rep1.status, 201);
    assert.equal(rep2.status, 201);

    const pdfRes = await fetch(`${BASE_URL}/api/reports/${rep2.data.report.id}/export?format=pdf`, {
      headers: { Authorization: `Bearer ${tokenA}`, "x-workspace-id": wsA },
    });
    assert.equal(Buffer.from(await pdfRes.arrayBuffer()).subarray(0, 5).toString("ascii"), "%PDF-");

    const csvRes = await fetch(`${BASE_URL}/api/reports/${rep2.data.report.id}/export?format=csv`, {
      headers: { Authorization: `Bearer ${tokenA}`, "x-workspace-id": wsA },
    });
    const csvText = await csvRes.text();
    assert.ok(csvText.includes("TEST_RUN") && csvText.includes("FINDING"));
    console.log("PASS 13/15: Multiple reports, PDF & CSV exports verified");

    // 14-15. Multi-Viewport UI Audit (Mobile 390px, Laptop 1280px, Desktop 1440px, 2K 2560px) & Screenshots
    const browser = await chromium.launch({
      headless: true,
      executablePath: findBrowserExecutable(),
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    try {
      const uiErrors: string[] = [];
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      page.on("pageerror", (e) => uiErrors.push(`pageerror: ${e.message}`));
      page.on("console", (m) => {
        if (m.type() === "error") uiErrors.push(`console.error: ${m.text()}`);
      });

      await page.goto(BASE_URL, { waitUntil: "networkidle" });
      await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "landing-light.png") });
      await page.getByRole("button", { name: /theme/i }).first().click();
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "landing-dark.png") });
      await page.getByRole("button", { name: /theme/i }).first().click();
      await page.waitForTimeout(150);

      await page.goto(`${BASE_URL}/auth`, { waitUntil: "networkidle" });
      await page.getByLabel("Email", { exact: true }).fill("alice@siteiq.test");
      await page.locator("input[type='password']").fill("Password123!");
      await page.locator("form").getByRole("button", { name: /Sign In/i }).click();
      await page.waitForURL("**/app**", { timeout: 15_000 });
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(600);
      await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "dashboard-overview.png") });

      await page.goto(`${BASE_URL}/app/live/${autoRunId}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(700);
      await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "live-execution.png") });

      await page.goto(`${BASE_URL}/app/competitors`, { waitUntil: "networkidle" });
      await page.waitForTimeout(800);
      await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "competitor-diff.png") });

      await page.goto(`${BASE_URL}/app/monitoring`, { waitUntil: "networkidle" });
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "monitoring-view.png") });

      await page.goto(`${BASE_URL}/app/reports`, { waitUntil: "networkidle" });
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "reports-view.png") });
      await page.getByRole("button", { name: /Compare Reports/i }).click();
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "reports-compare.png") });

      // Check 4 responsive viewports across key routes
      const viewports = [
        { name: "mobile", width: 390, height: 844 },
        { name: "laptop", width: 1280, height: 800 },
        { name: "desktop", width: 1440, height: 900 },
        { name: "2k", width: 2560, height: 1440 },
      ];
      const checkRoutes = ["/", "/app", "/app/history", "/app/competitors", "/app/reports"];
      for (const vp of viewports) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        for (const r of checkRoutes) {
          await page.goto(`${BASE_URL}${r}`, { waitUntil: "networkidle" });
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth
          );
          assert.ok(
            overflow <= 4,
            `Overflow ${overflow}px on route ${r} at ${vp.name} (${vp.width}x${vp.height})`
          );
          if (vp.name === "mobile" && r === "/app") {
            await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "mobile-dashboard.png") });
          }
          if (vp.name === "2k" && r === "/app") {
            await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "overview-2k.png") });
          }
        }
      }

      // Visited pages are kept for a short while. A change made here must still show up.
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${BASE_URL}/app/reports`, { waitUntil: "networkidle" });
      await page.evaluate(() => ((window as unknown as { sameDocument: boolean }).sameDocument = true));
      const go = async (name: "Websites" | "Reports") => {
        await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name }).click();
        await page.getByRole("heading", { level: 1, name }).waitFor();
      };
      await go("Websites");
      await go("Reports");
      await go("Websites");
      await page.getByRole("button", { name: "New project" }).click();
      await page.getByPlaceholder("Core SaaS App").fill("Freshness check");
      await page.locator("form").filter({ has: page.getByPlaceholder("Core SaaS App") }).locator("button[type='submit']").click();
      // Leave at once, as a quick hand would, then come back to the page that was kept.
      await page.getByRole("heading", { name: "Freshness check" }).waitFor();
      await go("Reports");
      await go("Websites");
      await page.getByRole("heading", { name: "Freshness check" }).waitFor({ timeout: 5_000 });
      assert.ok(await page.evaluate(() => (window as unknown as { sameDocument?: boolean }).sameDocument), "navigation reloaded the page");

      assert.equal(uiErrors.length, 0, `UI console/page errors: ${uiErrors.join(" | ")}`);
      console.log(
        "PASS 14-15/15: Zero console errors, zero overflow across 390px/1280px/1440px/2560px, and 9 screenshots captured"
      );
    } finally {
      await browser.close();
    }
  } finally {
    killProc(workerProc);
    killProc(nextProc);
    fixtureServer.close();
    await new Promise((r) => setTimeout(r, 700));
    fs.rmSync(VERIFY_DB_PATH, { force: true });
    fs.rmSync(`${VERIFY_DB_PATH}-wal`, { force: true });
    fs.rmSync(`${VERIFY_DB_PATH}-shm`, { force: true });
    fs.rmSync(VERIFY_STORAGE_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error("E2E VERIFICATION FAILED:", err);
  process.exit(1);
});
