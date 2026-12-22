import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";
import { startFixtureServer } from "../../scripts/test-fixtures/server";

const APP_PORT = 3006;
const BASE_URL = `http://127.0.0.1:${APP_PORT}`;
const FIXTURE_URL = "http://127.0.0.1:4100";

function loadEnvLocal(): Record<string, string> {
  const envPath = path.resolve(process.cwd(), ".env.local");
  const out: Record<string, string> = {};
  if (!fs.existsSync(envPath)) return out;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq <= 0) continue;
    const k = t.slice(0, eq).trim();
    const v = t.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    out[k] = v;
    if (process.env[k] === undefined) process.env[k] = v;
  }
  return out;
}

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
  loadEnvLocal();
  const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supaAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const supaService = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.SUPABASE_STORAGE_BUCKET || "siteiq-artifacts";

  if (!supaUrl || !supaAnon || !supaService) {
    throw new Error("Cloud Supabase environment variables are missing in .env.local");
  }

  // Verify local Ollama AI is running before starting
  const ollamaUrl = (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/$/, "");
  const ollamaModel = process.env.OLLAMA_MODEL || "qwen2.5:3b";
  const tagsRes = await fetch(`${ollamaUrl}/api/tags`);
  assert.equal(tagsRes.status, 200, "Ollama HTTP server must be reachable on 127.0.0.1:11434");
  const tagsJson = (await tagsRes.json()) as { models?: Array<{ name: string }> };
  assert.ok(
    (tagsJson.models ?? []).some((m) => m.name.startsWith(ollamaModel.split(":")[0]!)),
    `Expected Ollama model ${ollamaModel} installed`
  );

  const adminClient = createClient(supaUrl, supaService, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const anonClient = createClient(supaUrl, supaAnon, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const runSuffix = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const emailA = `cloud-alice-${runSuffix}@example.com`;
  const emailB = `cloud-bob-${runSuffix}@example.com`;
  const createdUserIds: string[] = [];
  const createdWorkspaceIds: string[] = [];
  const uploadedStorageKeys: string[] = [];

  const fixtureServer = await startFixtureServer();
  let nextProc: ChildProcess | null = null;
  let workerProc: ChildProcess | null = null;

  const cloudEnv: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: "production",
    NEXT_PUBLIC_APP_URL: BASE_URL,
    SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS: "127.0.0.1",
    SITEIQ_AI_PROVIDER: "ollama",
    SITEIQ_WORKER_POLL_MS: "500",
    SITEIQ_MAX_CONCURRENT_JOBS: "2",
  };
  delete cloudEnv.SITEIQ_FORCE_LOCAL_DB;

  try {
    const nextCli = path.resolve(process.cwd(), "node_modules", "next", "dist", "bin", "next");
    nextProc = spawn(
      process.execPath,
      [nextCli, "start", "-p", String(APP_PORT), "-H", "127.0.0.1"],
      { env: cloudEnv, stdio: ["ignore", "pipe", "pipe"] }
    );
    nextProc.stderr?.on("data", (d) => console.error("[next-cloud]", String(d).trim()));

    const tsxCli = path.resolve(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");
    workerProc = spawn(process.execPath, [tsxCli, "worker/index.ts"], {
      env: cloudEnv,
      stdio: ["ignore", "pipe", "pipe"],
    });
    workerProc.stdout?.on("data", (d) => console.log("[worker-cloud]", String(d).trim()));
    workerProc.stderr?.on("data", (d) => console.error("[worker-cloud-err]", String(d).trim()));

    // 1. Health check in Cloud Supabase + Ollama mode
    const health = await waitFor(async () => {
      try {
        const res = await apiJson<{
          ok: boolean;
          databaseMode: string;
          authMode: string;
          storageMode: string;
          rateLimiterBackend: string;
          aiProvider: string;
          googleOAuthEnabled: boolean;
          secureSecretsConfigured: boolean;
          workerOnline: boolean;
        }>("/api/health");
        return res.status === 200 && res.data.ok && res.data.workerOnline ? res.data : null;
      } catch {
        return null;
      }
    }, 35_000, "Cloud Supabase + Next.js + Worker heartbeat");

    assert.equal(health.databaseMode, "supabase");
    assert.equal(health.authMode, "supabase");
    assert.equal(health.storageMode, "supabase");
    assert.equal(health.rateLimiterBackend, "postgres");
    assert.equal(health.aiProvider, "ollama");
    assert.equal(health.googleOAuthEnabled, true);
    assert.equal(health.secureSecretsConfigured, true);
    console.log(
      "CLOUD PASS 1/8: Cloud Supabase DB/Auth/Storage, Postgres rate limiter, Ollama AI & worker online"
    );

    // 2. Verify Google OAuth PKCE initiation & cookie storage
    const oauthRes = await apiJson<{ configured: boolean; url: string }>("/api/auth/oauth");
    assert.equal(oauthRes.status, 200, "Expected PKCE Google OAuth authorize URL");
    assert.equal(oauthRes.data.configured, true);
    assert.ok(oauthRes.data.url.startsWith(`${supaUrl}/auth/v1/authorize`));
    const pkceCookie = oauthRes.headers.get("set-cookie") ?? "";
    assert.ok(pkceCookie.includes("siteiq_pkce="), "Expected PKCE verifier cookie stored");
    console.log("CLOUD PASS 2/8: Google OAuth PKCE authorize URL + verifier cookie verified");

    // 3. Supabase Auth Signup, Login (with refresh cookie), and Direct Anon RLS Enforcement
    const signupA = await apiJson<{
      user: { id: string; email: string };
      workspace: { id: string };
      token: string;
    }>("/api/auth/signup", {
      method: "POST",
      body: {
        email: emailA,
        name: "Cloud Alice QA",
        password: "Password123!",
        workspaceName: "Cloud Alice Workspace",
      },
    });
    assert.equal(signupA.status, 201, `Cloud signup A failed: ${JSON.stringify(signupA.data)}`);
    createdUserIds.push(signupA.data.user.id);
    const wsA = signupA.data.workspace.id;
    createdWorkspaceIds.push(wsA);

    const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: emailA, password: "Password123!" }),
    });
    assert.equal(loginRes.status, 200);
    const loginSetCookie = loginRes.headers.get("set-cookie") ?? "";
    assert.ok(
      loginSetCookie.includes("siteiq_session=") && loginSetCookie.includes("siteiq_refresh="),
      "Expected both access and refresh HttpOnly cookies on Supabase login"
    );
    const loginJson = (await loginRes.json()) as { token: string };
    const tokenA = loginJson.token;

    const signupB = await apiJson<{
      user: { id: string };
      workspace: { id: string };
      token: string;
    }>("/api/auth/signup", {
      method: "POST",
      body: {
        email: emailB,
        name: "Cloud Bob Isolated",
        password: "Password123!",
        workspaceName: "Cloud Bob Workspace",
      },
    });
    assert.equal(signupB.status, 201);
    createdUserIds.push(signupB.data.user.id);
    createdWorkspaceIds.push(signupB.data.workspace.id);
    const tokenB = signupB.data.token;

    // Verify PostgREST RLS denies anonymous reads across tenant & internal tables
    for (const tbl of [
      "users",
      "workspaces",
      "websites",
      "test_runs",
      "findings",
      "rate_limits",
      "worker_heartbeats",
    ]) {
      const { data: anonRows } = await anonClient.from(tbl).select("*").limit(5);
      assert.equal(
        anonRows?.length ?? 0,
        0,
        `Expected RLS to hide "${tbl}" rows from anonymous PostgREST key`
      );
    }
    console.log("CLOUD PASS 3/8: Supabase Auth sessions, refresh cookie & Postgres RLS verified");

    // 4. Tenant Isolation, SSRF Blocking & Postgres check_rate_limit Enforcement
    const crossTenant = await apiJson("/api/projects", { token: tokenB, workspaceId: wsA });
    assert.equal(crossTenant.status, 403);

    const projRes = await apiJson<{ project: { id: string } }>("/api/projects", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: { name: "Cloud Verification Project", description: "Cloud Supabase verification" },
    });
    assert.equal(projRes.status, 201);
    const projectId = projRes.data.project.id;

    const ssrfRes = await apiJson("/api/websites", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: {
        projectId,
        name: "Metadata SSRF",
        url: "http://169.254.169.254/latest/meta-data/",
        ownershipConfirmed: true,
        isAuthorized: true,
      },
    });
    assert.equal(ssrfRes.status, 400);

    // Trigger Postgres atomic check_rate_limit directly via /api/auth/reset burst
    let hit429 = false;
    for (let i = 0; i < 12; i += 1) {
      const rl = await apiJson("/api/auth/reset", {
        method: "POST",
        body: { email: emailA },
      });
      if (rl.status === 429) {
        assert.ok(Number(rl.headers.get("retry-after")) >= 1);
        hit429 = true;
        break;
      }
    }
    assert.equal(hit429, true, "Expected Postgres check_rate_limit RPC to enforce 429");
    console.log(
      "CLOUD PASS 4/8: Tenant isolation (403), SSRF blocking (400) & Postgres rate limit (429) verified"
    );

    // 5. Real Public Website Audit (https://example.com) + Private Supabase Storage
    const pubSiteRes = await apiJson<{ website: { id: string } }>("/api/websites", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: {
        projectId,
        name: "Example Public",
        url: "https://example.com/",
        ownershipConfirmed: true,
        isAuthorized: true,
      },
    });
    assert.equal(pubSiteRes.status, 201);
    const pubId = pubSiteRes.data.website.id;

    const pubRunCreate = await apiJson<{ run: { id: string } }>("/api/runs", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: { websiteId: pubId, mode: "auto" },
    });
    assert.equal(pubRunCreate.status, 201);
    const pubRunId = pubRunCreate.data.run.id;

    const pubRunDone = await waitFor(async () => {
      const r = await apiJson<{
        run: { status: string; health_score: number };
        screenshots: Array<{ id: string; storage_key: string }>;
      }>(`/api/runs/${pubRunId}`, { token: tokenA, workspaceId: wsA });
      return r.data.run.status === "completed" || r.data.run.status === "failed" ? r.data : null;
    }, 60_000, "Cloud https://example.com Playwright run");
    assert.equal(pubRunDone.run.status, "completed");
    assert.equal(pubRunDone.run.health_score, 100);
    assert.ok(pubRunDone.screenshots.length > 0, "Expected screenshot in private Supabase Storage");
    for (const s of pubRunDone.screenshots) uploadedStorageKeys.push(s.storage_key);

    const shot = pubRunDone.screenshots[0]!;
    const authShotRes = await fetch(`${BASE_URL}/api/screenshots/${shot.id}`, {
      headers: { Authorization: `Bearer ${tokenA}`, "x-workspace-id": wsA },
    });
    assert.equal(authShotRes.status, 200);
    const shotBytes = Buffer.from(await authShotRes.arrayBuffer());
    assert.ok(shotBytes.byteLength > 2000);

    // Direct public storage URL must be blocked since bucket public=false
    const publicStorageRes = await fetch(`${supaUrl}/storage/v1/object/public/${bucket}/${shot.storage_key}`);
    assert.ok(publicStorageRes.status >= 400, "Expected private bucket URL to deny public access");

    // TLS monitoring check against https://example.com
    const sslMon = await apiJson<{ config: { id: string } }>("/api/monitoring", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: { name: "Cloud TLS Monitor", websiteId: pubId, checkType: "ssl", frequencyMinutes: 60 },
    });
    assert.equal(sslMon.status, 201);
    const sslRun = await apiJson<{ event: { ssl_days_remaining: number | null; status: string } }>(
      `/api/monitoring/${sslMon.data.config.id}/run`,
      { method: "POST", token: tokenA, workspaceId: wsA }
    );
    assert.ok((sslRun.data.event.ssl_days_remaining ?? 0) > 0);
    console.log(
      `CLOUD PASS 5/8: Public HTTPS run + Private Supabase Storage (bucket=private) + TLS (${sslRun.data.event.ssl_days_remaining}d) verified`
    );

    // 6. Defect Inspection + Real Ollama qwen2.5:3b AI Summary + Report Export
    const siteARes = await apiJson<{ website: { id: string } }>("/api/websites", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: {
        projectId,
        name: "Cloud Fixture A",
        url: `${FIXTURE_URL}/site-a`,
        ownershipConfirmed: true,
        isAuthorized: true,
      },
    });
    assert.equal(siteARes.status, 201);
    const siteAId = siteARes.data.website.id;

    const siteARunRes = await apiJson<{ run: { id: string } }>("/api/runs", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: { websiteId: siteAId, mode: "auto" },
    });
    assert.equal(siteARunRes.status, 201);
    const siteARunId = siteARunRes.data.run.id;

    const siteADone = await waitFor(async () => {
      const r = await apiJson<{
        run: {
          status: string;
          health_score: number;
          ai_analysis_json: { provider?: string } | null;
        };
        findings: Array<{ id: string }>;
        screenshots: Array<{ id: string; storage_key: string }>;
      }>(`/api/runs/${siteARunId}`, { token: tokenA, workspaceId: wsA });
      return r.data.run.status === "completed" || r.data.run.status === "failed" ? r.data : null;
    }, 90_000, "Cloud SiteA Playwright + Ollama audit");
    assert.equal(siteADone.run.status, "completed");
    assert.ok(siteADone.findings.length >= 10);
    for (const s of siteADone.screenshots) uploadedStorageKeys.push(s.storage_key);

    const repRes = await apiJson<{
      report: {
        id: string;
        ai_executive_summary: string;
        payload_json: { aiProvider?: string };
      };
    }>("/api/reports", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: {
        title: "Cloud Verification Report",
        reportType: "executive",
        periodDays: 7,
      },
    });
    assert.equal(repRes.status, 201);
    const aiUsed =
      repRes.data.report.payload_json?.aiProvider === "ollama" ||
      siteADone.run.ai_analysis_json?.provider === "ollama";
    assert.equal(
      aiUsed,
      true,
      `Expected live Ollama AI summary (got run=${siteADone.run.ai_analysis_json?.provider}, report=${repRes.data.report.payload_json?.aiProvider})`
    );
    const pdfRes = await fetch(`${BASE_URL}/api/reports/${repRes.data.report.id}/export?format=pdf`, {
      headers: { Authorization: `Bearer ${tokenA}`, "x-workspace-id": wsA },
    });
    assert.equal(Buffer.from(await pdfRes.arrayBuffer()).subarray(0, 5).toString("ascii"), "%PDF-");
    console.log(
      `CLOUD PASS 6/8: Cloud defect audit (${siteADone.findings.length} findings), real Ollama AI (${ollamaModel}) & PDF verified`
    );

    // 7. Hybrid Worker --once Drain Verification
    await fetch(`${FIXTURE_URL}/control/competitor?v=1`);
    const compCreate = await apiJson<{ competitor: { id: string } }>("/api/competitors", {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
      body: { name: "Cloud Rival", url: `${FIXTURE_URL}/competitor`, respectRobotsTxt: true },
    });
    assert.equal(compCreate.status, 201);
    const compId = compCreate.data.competitor.id;
    const snapReq = await apiJson<{ snapshot: { id: string } }>(`/api/competitors/${compId}/snapshot`, {
      method: "POST",
      token: tokenA,
      workspaceId: wsA,
    });
    assert.equal(snapReq.status, 201);

    const compDone = await waitFor(async () => {
      const d = await apiJson<{
        snapshots: Array<{ id: string; status: string; screenshot_id: string | null }>;
      }>(`/api/competitors/${compId}`, { token: tokenA, workspaceId: wsA });
      const found = d.data.snapshots.find(
        (s) => s.id === snapReq.data.snapshot.id && s.status === "completed"
      );
      return found ?? null;
    }, 30_000, "Cloud competitor snapshot");
    assert.equal(compDone.status, "completed");

    // Verify --once exits cleanly once queue is empty
    const onceRes = spawnSync(process.execPath, [tsxCli, "worker/index.ts", "--once"], {
      env: cloudEnv,
      encoding: "utf8",
      timeout: 30_000,
    });
    assert.equal(onceRes.status, 0, `worker --once exited with ${onceRes.status}: ${onceRes.stderr}`);
    console.log("CLOUD PASS 7/8: Competitor snapshot + hybrid worker --once drain mode verified");

    // 8. Browser UI E2E against Live Cloud Supabase Next.js Server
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

      await page.goto(`${BASE_URL}/auth`, { waitUntil: "networkidle" });
      await page.getByPlaceholder("you@company.com").fill(emailA);
      await page.getByPlaceholder("Enter password").fill("Password123!");
      await page.locator("form").getByRole("button", { name: /Sign In/i }).click();
      await page.waitForURL("**/app**", { timeout: 20_000 });
      await page.waitForLoadState("networkidle");

      for (const route of [
        "/app",
        `/app/live/${siteARunId}`,
        "/app/reports",
        "/app/settings/workspace",
      ]) {
        await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
        assert.ok(overflow <= 4, `Overflow ${overflow}px on ${route}`);
      }

      const wsBody = await page.innerText("body");
      assert.ok(wsBody.includes("supabase"), "Expected workspace settings to confirm Supabase mode");
      assert.ok(wsBody.includes("ollama"), "Expected workspace settings to confirm Ollama AI");

      assert.equal(uiErrors.length, 0, `Cloud UI errors: ${uiErrors.join(" | ")}`);
      console.log("CLOUD PASS 8/8: Live Cloud-Supabase browser UI verified with 0 errors");
    } finally {
      await browser.close();
    }
  } finally {
    killProc(workerProc);
    killProc(nextProc);
    fixtureServer.close();

    // Clean up temporary verification data in Cloud Supabase so the live DB remains pristine
    try {
      if (createdWorkspaceIds.length > 0) {
        const { data: wsShots } = await adminClient
          .from("screenshots")
          .select("storage_key")
          .in("workspace_id", createdWorkspaceIds);
        for (const row of wsShots ?? []) {
          const key = (row as { storage_key?: string }).storage_key;
          if (key && !uploadedStorageKeys.includes(key)) uploadedStorageKeys.push(key);
        }
      }
      if (uploadedStorageKeys.length > 0) {
        await adminClient.storage.from(bucket).remove(uploadedStorageKeys);
      }
      for (const wsId of createdWorkspaceIds) {
        await adminClient.from("workspaces").delete().eq("id", wsId);
      }
      for (const uid of createdUserIds) {
        await adminClient.from("users").delete().eq("id", uid);
        await adminClient.auth.admin.deleteUser(uid).catch(() => {});
      }
      await adminClient.from("rate_limits").delete().or("key.like.reset:%,key.like.signup:%,key.like.login:%");
    } catch (cleanupErr) {
      console.error("[cloud-cleanup] warning:", cleanupErr);
    }
  }
}

main().catch((err) => {
  console.error("CLOUD E2E VERIFICATION FAILED:", err);
  process.exit(1);
});
