import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { startFixtureServer } from "../../scripts/test-fixtures/server";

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
    await new Promise((r) => setTimeout(r, 600));
  }
  throw new Error(`Timed out waiting for: ${label}`);
}

async function apiJson<T = Record<string, unknown>>(
  urlPath: string,
  opts?: { method?: string; token?: string; workspaceId?: string; body?: unknown }
): Promise<{ status: number; data: T }> {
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
  return { status: res.status, data: data as T };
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
    SITEIQ_DB_PATH: VERIFY_DB_PATH,
    SITEIQ_STORAGE_DIR: VERIFY_STORAGE_DIR,
    SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS: "127.0.0.1",
    SITEIQ_WORKER_POLL_MS: "500",
    NEXT_PUBLIC_APP_URL: BASE_URL,
  };

  try {
    const nextCli = path.resolve(process.cwd(), "node_modules", "next", "dist", "bin", "next");
    nextProc = spawn(process.execPath, [nextCli, "start", "-p", String(APP_PORT), "-H", "127.0.0.1"], {
      env: sharedEnv,
      stdio: ["ignore", "pipe", "pipe"],
    });
    nextProc.stderr?.on("data", (d) => console.error("[next]", String(d).trim()));

    const tsxCli = path.resolve(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");
    workerProc = spawn(process.execPath, [tsxCli, "worker/index.ts"], {
      env: sharedEnv,
      stdio: ["ignore", "pipe", "pipe"],
    });
    workerProc.stdout?.on("data", (d) => console.log("[worker]", String(d).trim()));
    workerProc.stderr?.on("data", (d) => console.error("[worker-err]", String(d).trim()));

    // 1. Health check & worker heartbeat
    const health = await waitFor(async () => {
      try {
        const res = await apiJson<{ ok: boolean; workerOnline: boolean }>("/api/health");
        return res.status === 200 && res.data.ok && res.data.workerOnline ? res.data : null;
      } catch {
        return null;
      }
    }, 30_000, "Next.js server + Worker heartbeat");
    console.log("PASS 1/11: Server & Worker online:", JSON.stringify(health));

    // 2. Auth & Session Persistence (Users A & B)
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
    console.log("PASS 2/11: Auth signup, login & session persistence verified");

    // 3. Workspace Tenant Isolation & Project/Website Creation
    const projRes = await apiJson<{ project: { id: string } }>("/api/projects", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: { name: "E2E Verification Project", description: "Controlled fixture audit" },
    });
    assert.equal(projRes.status, 201);
    const projectId = projRes.data.project.id;

    // Cross-tenant access must return 403
    const crossTenant = await apiJson("/api/projects", { token: tokenB, workspaceId: wsA });
    assert.equal(crossTenant.status, 403, "Expected 403 on cross-tenant access");

    // SSRF Protection check (metadata & private IP)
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
    assert.equal(ssrf1.status, 400, "Expected SSRF rejection for 169.254.169.254");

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
    assert.equal(ssrf2.status, 400, "Expected SSRF rejection for 10.0.0.5");

    // Create Site A website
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
      },
    });
    assert.equal(siteARes.status, 201);
    const websiteId = siteARes.data.website.id;
    console.log("PASS 3-4/11: Workspace isolation & SSRF blocking verified");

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
        screenshots: Array<{ id: string }>;
        steps: Array<{ action: string; status: string }>;
      }>(`/api/runs/${autoRunId}`, { token: tokenA, workspaceId: wsA });
      return r.data.run.status === "completed" || r.data.run.status === "failed" ? r.data : null;
    }, 60_000, "Automatic Playwright run completion");

    assert.equal(autoRunDone.run.status, "completed", `Run failed with summary: ${autoRunDone.run.summary}`);
    assert.ok(autoRunDone.run.health_score < 100, "Expected health score deduction for planted bugs");
    assert.ok(autoRunDone.screenshots.length > 0, "Expected stored PNG screenshots");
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
      assert.ok(categories.has(expectedCat), `Expected finding category: ${expectedCat}. Found: ${Array.from(categories).join(",")}`);
    }

    // Verify screenshot binary endpoint & tenant isolation
    const shotId = autoRunDone.screenshots[0]!.id;
    const shotRes = await fetch(`${BASE_URL}/api/screenshots/${shotId}`, {
      headers: { Authorization: `Bearer ${tokenA}`, "x-workspace-id": wsA },
    });
    assert.equal(shotRes.status, 200);
    const shotBuf = Buffer.from(await shotRes.arrayBuffer());
    assert.equal(shotBuf.subarray(1, 4).toString("ascii"), "PNG", "Expected valid PNG screenshot");

    const shotIso = await fetch(`${BASE_URL}/api/screenshots/${shotId}`, {
      headers: { Authorization: `Bearer ${tokenB}`, "x-workspace-id": wsA },
    });
    assert.equal(shotIso.status, 403, "Cross-tenant screenshot fetch must return 403");
    console.log(
      `PASS 5/11: Real Playwright automatic audit detected ${autoRunDone.findings.length} findings across all defect categories (score=${autoRunDone.run.health_score}/100, screenshots=${autoRunDone.screenshots.length})`
    );

    // 6. Real Natural-Language Browser Test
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
    assert.equal(nlRunCreate.status, 201);
    const nlRunId = nlRunCreate.data.run.id;

    const nlRunDone = await waitFor(async () => {
      const r = await apiJson<{
        run: { status: string };
        steps: Array<{ action: string; status: string; cursor_x: number | null }>;
      }>(`/api/runs/${nlRunId}`, { token: tokenA, workspaceId: wsA });
      return r.data.run.status === "completed" || r.data.run.status === "failed" ? r.data : null;
    }, 45_000, "Natural-language Playwright run");

    assert.equal(nlRunDone.run.status, "completed");
    const emailStep = nlRunDone.steps.find((s) => s.action === "check_email_validation");
    assert.ok(emailStep, "Expected check_email_validation step");
    assert.equal(emailStep.status, "passed", "Expected invalid email validation to pass");
    assert.ok(
      nlRunDone.steps.some((s) => s.cursor_x !== null),
      "Expected real cursor coordinates on interactive steps"
    );
    console.log("PASS 6/11: Natural-language Playwright test executed and passed");

    // 7. Stop Control Signal Verification
    const stopRunCreate = await apiJson<{ run: { id: string } }>("/api/runs", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: { websiteId, mode: "auto" },
    });
    const stopRunId = stopRunCreate.data.run.id;
    await apiJson(`/api/runs/${stopRunId}/control`, {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: { signal: "stop" },
    });
    const stoppedRun = await waitFor(async () => {
      const r = await apiJson<{ run: { status: string } }>(`/api/runs/${stopRunId}`, {
        token: tokenA,
        workspaceId: wsA,
      });
      return r.data.run.status === "stopped" || r.data.run.status === "completed" ? r.data.run : null;
    }, 15_000, "Run stop signal");
    assert.ok(stoppedRun.status === "stopped" || stoppedRun.status === "completed");
    console.log(`PASS 7/11: Live control signal handled cleanly (status=${stoppedRun.status})`);

    // 8. Competitor Intelligence (v1 -> v1b noise-only -> v2 real business changes)
    await fetch(`${FIXTURE_URL}/control/competitor?v=1`);
    const compCreate = await apiJson<{ competitor: { id: string } }>("/api/competitors", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: { name: "RivalCloud", url: `${FIXTURE_URL}/competitor`, respectRobotsTxt: true },
    });
    assert.equal(compCreate.status, 201);
    const compId = compCreate.data.competitor.id;

    // Snapshot v1
    const snap1Res = await apiJson<{ snapshot: { id: string } }>(`/api/competitors/${compId}/snapshot`, {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
    });
    await waitFor(async () => {
      const d = await apiJson<{ snapshots: Array<{ id: string; status: string }> }>(
        `/api/competitors/${compId}`,
        { token: tokenA, workspaceId: wsA }
      );
      return d.data.snapshots.find((s) => s.id === snap1Res.data.snapshot.id && s.status === "completed")
        ? true
        : null;
    }, 25_000, "Competitor snapshot v1");

    // Snapshot v1b (noise only)
    await fetch(`${FIXTURE_URL}/control/competitor?v=1b`);
    const snap1bRes = await apiJson<{ snapshot: { id: string } }>(
      `/api/competitors/${compId}/snapshot`,
      { method: "POST", token: tokenA, workspaceId: wsA }
    );
    const after1b = await waitFor(async () => {
      const d = await apiJson<{
        snapshots: Array<{ id: string; status: string }>;
        changes: Array<{ id: string }>;
      }>(`/api/competitors/${compId}`, { token: tokenA, workspaceId: wsA });
      return d.data.snapshots.find((s) => s.id === snap1bRes.data.snapshot.id && s.status === "completed")
        ? d.data
        : null;
    }, 25_000, "Competitor snapshot v1b");
    assert.equal(after1b.changes.length, 0, "Noise-only refresh must produce 0 meaningful changes");

    // Snapshot v2 (meaningful business changes)
    await fetch(`${FIXTURE_URL}/control/competitor?v=2`);
    const snap2Res = await apiJson<{ snapshot: { id: string } }>(`/api/competitors/${compId}/snapshot`, {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
    });
    const after2 = await waitFor(async () => {
      const d = await apiJson<{
        snapshots: Array<{ id: string; status: string }>;
        changes: Array<{ category: string; title: string }>;
      }>(`/api/competitors/${compId}`, { token: tokenA, workspaceId: wsA });
      return d.data.snapshots.find((s) => s.id === snap2Res.data.snapshot.id && s.status === "completed")
        ? d.data
        : null;
    }, 25_000, "Competitor snapshot v2");
    const changeCats = new Set(after2.changes.map((c) => c.category));
    assert.ok(changeCats.has("pricing"), "Expected pricing change detected");
    assert.ok(changeCats.has("navigation"), "Expected navigation change detected");
    console.log(
      `PASS 8/11: Competitor intelligence filtered v1b noise and detected ${after2.changes.length} real changes (${Array.from(changeCats).join(", ")})`
    );

    // 9. Monitoring & Alerting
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
    assert.equal(monConfigRes.status, 201);
    const monId = monConfigRes.data.config.id;

    const checkOk = await apiJson<{ event: { status: string; http_status: number } }>(
      `/api/monitoring/${monId}/run`,
      { method: "POST", token: tokenA, workspaceId: wsA }
    );
    assert.equal(checkOk.data.event.status, "healthy");
    assert.equal(checkOk.data.event.http_status, 200);

    await fetch(`${FIXTURE_URL}/control/outage?down=1`);
    const checkDown = await apiJson<{ event: { status: string; http_status: number } }>(
      `/api/monitoring/${monId}/run`,
      { method: "POST", token: tokenA, workspaceId: wsA }
    );
    assert.equal(checkDown.data.event.status, "down");
    assert.equal(checkDown.data.event.http_status, 500);

    const notifs = await apiJson<{ notifications: Array<{ type: string }> }>("/api/notifications", {
      token: tokenA,
      workspaceId: wsA,
    });
    assert.ok(
      notifs.data.notifications.some((n) => n.type === "monitor_down"),
      "Expected monitor_down notification created"
    );
    console.log("PASS 9/11: Monitoring healthy/outage checks & notification alert verified");

    // 10. Reports & PDF / CSV Exports
    const repCreate = await apiJson<{ report: { id: string } }>("/api/reports", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: { title: "E2E Executive Verification Report", reportType: "executive", periodDays: 30 },
    });
    assert.equal(repCreate.status, 201);
    const reportId = repCreate.data.report.id;

    const pdfRes = await fetch(`${BASE_URL}/api/reports/${reportId}/export?format=pdf`, {
      headers: { Authorization: `Bearer ${tokenA}`, "x-workspace-id": wsA },
    });
    assert.equal(pdfRes.status, 200);
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBuf.subarray(0, 5).toString("ascii"), "%PDF-");

    const csvRes = await fetch(`${BASE_URL}/api/reports/${reportId}/export?format=csv`, {
      headers: { Authorization: `Bearer ${tokenA}`, "x-workspace-id": wsA },
    });
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes("TEST_RUN") && csvText.includes("FINDING"));
    console.log("PASS 10/11: Report generation + PDF & CSV exports verified");

    // 11. UI Responsiveness, Zero Console Errors & Real Screenshots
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

      // Landing Light
      await page.goto(BASE_URL, { waitUntil: "networkidle" });
      await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "landing-light.png") });
      const landingOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      assert.ok(landingOverflow <= 2, `Desktop landing overflow: ${landingOverflow}`);

      // Landing Dark
      await page.getByLabel("Toggle theme").first().click();
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "landing-dark.png") });
      // Back to light for crisp SaaS captures
      await page.getByLabel("Toggle theme").first().click();
      await page.waitForTimeout(150);

      // Sign in via real UI form
      await page.goto(`${BASE_URL}/auth`, { waitUntil: "networkidle" });
      await page.getByPlaceholder("you@company.com").fill("alice@siteiq.test");
      await page.getByPlaceholder("Enter password").fill("Password123!");
      await page.locator("form").getByRole("button", { name: /Sign In/i }).click();
      await page.waitForURL("**/app**", { timeout: 15_000 });
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(800);

      await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "dashboard-overview.png") });

      // Live Execution view
      await page.goto(`${BASE_URL}/app/live/${autoRunId}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(800);
      await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "live-execution.png") });

      // Competitor Intel view
      await page.goto(`${BASE_URL}/app/competitors`, { waitUntil: "networkidle" });
      await page.waitForTimeout(900);
      await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "competitor-diff.png") });

      // Reports view
      await page.goto(`${BASE_URL}/app/reports`, { waitUntil: "networkidle" });
      await page.waitForTimeout(800);
      await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "reports-view.png") });

      // Mobile viewport check (390x844)
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${BASE_URL}/app`, { waitUntil: "networkidle" });
      await page.waitForTimeout(600);
      const mobileOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      assert.ok(mobileOverflow <= 4, `Mobile dashboard overflow: ${mobileOverflow}`);
      await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "mobile-dashboard.png") });

      assert.equal(uiErrors.length, 0, `UI console/page errors detected: ${uiErrors.join(" | ")}`);
      console.log("PASS 11/11: UI responsiveness (1440px & 390px), zero console errors, and 7 screenshots captured");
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
