/**
 * Repeatable performance measurement against a local production build.
 * Run `npm run build` first, then `npx tsx scripts/perf-baseline.ts`.
 * Uses a throwaway SQLite database and the local fixture site, never cloud data.
 */
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { startFixtureServer } from "./test-fixtures/server";

const PORT = 3006;
const BASE = `http://127.0.0.1:${PORT}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "siteiq-perf-"));

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const ms = (n: number) => `${Math.round(n)} ms`;

async function main() {
  const fixtures = await startFixtureServer();
  const server = spawn(
    process.execPath,
    [path.resolve("node_modules/next/dist/bin/next"), "start", "-p", String(PORT), "-H", "127.0.0.1"],
    {
      stdio: ["ignore", "ignore", "inherit"],
      env: {
        ...process.env,
        NODE_ENV: "production",
        SITEIQ_FORCE_LOCAL_DB: "1",
        SITEIQ_AI_PROVIDER: "deterministic",
        SITEIQ_DB_PATH: path.join(dir, "perf.db"),
        SITEIQ_STORAGE_DIR: path.join(dir, "storage"),
        SESSION_SECRET: crypto.randomBytes(32).toString("hex"),
        CREDENTIALS_ENCRYPTION_KEY: crypto.randomBytes(32).toString("hex"),
        SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS: "127.0.0.1",
        NEXT_PUBLIC_APP_URL: BASE,
      },
    }
  );

  try {
    for (let i = 0; i < 60; i += 1) {
      if (await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)) break;
      await new Promise((r) => setTimeout(r, 500));
    }

    let token = "";
    const api = async <T>(url: string, body?: unknown) => {
      const started = performance.now();
      const res = await fetch(BASE + url, {
        method: body ? "POST" : "GET",
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = (await res.json()) as T;
      if (!res.ok) throw new Error(`${url} ${res.status} ${JSON.stringify(data)}`);
      return { data, took: performance.now() - started };
    };

    const signup = await api<{ token: string }>("/api/auth/signup", {
      email: "perf@siteiq.test",
      name: "Perf",
      password: `Perf-${crypto.randomUUID()}`,
      workspaceName: "Perf",
    });
    token = signup.data.token;
    const projects = await api<{ projects: Array<{ id: string }> }>("/api/projects");
    const projectId =
      projects.data.projects[0]?.id ??
      (await api<{ project: { id: string } }>("/api/projects", { name: "Perf project" })).data.project.id;
    const website = await api<{ website: { id: string } }>("/api/websites", {
      projectId,
      name: "Fixture",
      url: "http://127.0.0.1:4100/site-a",
      isAuthorized: true,
      ownershipConfirmed: true,
    });
    console.log(`Add website                 ${ms(website.took)}`);

    const created = await api<{ run: { id: string } }>("/api/runs", { websiteId: website.data.website.id });
    const clicked = performance.now() - created.took;
    console.log(`Start test (API reply)      ${ms(created.took)}`);
    let firstStep = 0;
    type Run = { status: string; created_at: string; started_at: string | null; completed_at: string | null };
    type Detail = { run: Run; steps: Array<{ created_at: string; duration_ms: number; screenshot_id: string | null }> };
    let detail: Detail;
    for (;;) {
      detail = (await api<Detail>(`/api/runs/${created.data.run.id}`)).data;
      if (!firstStep && detail.steps.length) firstStep = performance.now() - clicked;
      if (["completed", "failed", "stopped"].includes(detail.run.status)) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const at = (s: string | null) => (s ? Date.parse(s) : 0);
    const inSteps = detail.steps.reduce((sum, s) => sum + s.duration_ms, 0);
    console.log(`Click to first real step    ${ms(firstStep)}`);
    console.log(`Queue wait                  ${ms(at(detail.run.started_at) - at(detail.run.created_at))}`);
    console.log(`Run total (${detail.run.status})     ${ms(at(detail.run.completed_at) - at(detail.run.started_at))}`);
    console.log(`  inside measured steps     ${ms(inSteps)}  (${detail.steps.length} steps, ${detail.steps.filter((s) => s.screenshot_id).length} frames)`);

    const browser = await chromium.launch({ channel: "msedge" });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const measure = async (route: string) => {
      const loads: number[] = [];
      let script = 0;
      let total = 0;
      for (let i = 0; i < 5; i += 1) {
        await page.goto(BASE + route, { waitUntil: "load" });
        const timing = await page.evaluate(() => {
          const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
          const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
          return {
            load: nav.loadEventEnd,
            script: resources.filter((r) => r.name.endsWith(".js")).reduce((s, r) => s + r.decodedBodySize, 0),
            total: resources.reduce((s, r) => s + r.decodedBodySize, nav.decodedBodySize),
          };
        });
        loads.push(timing.load);
        ({ script, total } = timing);
      }
      console.log(
        `${route.padEnd(24)} load ${ms(median(loads)).padStart(8)}   JS ${Math.round(script / 1024)} KB   all ${Math.round(total / 1024)} KB`
      );
    };
    console.log("\nSigned out (median of 5)");
    for (const route of ["/", "/auth"]) await measure(route);
    await context.addCookies([{ name: "siteiq_session", value: token, url: BASE }]);
    console.log("Signed in (median of 5)");
    for (const route of ["/app", "/app/testing", "/app/projects", "/app/history", "/app/reports"]) await measure(route);
    await browser.close();
  } finally {
    if (process.platform === "win32" && server.pid) {
      spawnSync("taskkill", ["/pid", String(server.pid), "/t", "/f"], { stdio: "ignore" });
    } else server.kill("SIGTERM");
    fixtures.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
