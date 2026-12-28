/**
 * Click-to-content times between the signed-in pages, against a local production build.
 * Run `npm run build` first, then `npx tsx scripts/perf-nav.ts [data folder]`.
 *
 * The data folder is seeded on first use and reused after that, so two builds can be
 * measured against the same data. Each measurement works on a copy of it.
 * PERF_LATENCY_MS adds network distance between the browser and the server.
 * PERF_HOVER_MS is how long the pointer rests on a link first; 0 is a touch screen or a fast hand.
 */
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { startFixtureServer } from "./test-fixtures/server";

const PORT = 3008;
const BASE = `http://127.0.0.1:${PORT}`;
const LATENCY_MS = Number(process.env.PERF_LATENCY_MS ?? 80);
const ROUNDS = Number(process.env.PERF_ROUNDS ?? 5);
const HOVER_MS = Number(process.env.PERF_HOVER_MS ?? 200);
const seedDir = path.resolve(process.argv[2] ?? path.join(os.tmpdir(), "siteiq-perf-nav"));
const secret = (name: string) => crypto.createHash("sha256").update(`siteiq-perf-${name}`).digest("hex");
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let dbCalls = 0;

async function startServer(dir: string, delayMs: string) {
  const server = spawn(process.execPath, [path.resolve("node_modules/next/dist/bin/next"), "start", "-p", String(PORT), "-H", "127.0.0.1"], {
    stdio: ["ignore", "pipe", "inherit"],
    env: {
      ...process.env,
      NODE_ENV: "production",
      SITEIQ_FORCE_LOCAL_DB: "1",
      SITEIQ_AI_PROVIDER: "deterministic",
      SITEIQ_DB_PATH: path.join(dir, "perf.db"),
      SITEIQ_STORAGE_DIR: path.join(dir, "storage"),
      SESSION_SECRET: secret("session"),
      CREDENTIALS_ENCRYPTION_KEY: secret("credentials"),
      SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS: "127.0.0.1",
      NEXT_PUBLIC_APP_URL: BASE,
      // Read only by the measuring hook, when one is added to the database layer.
      SITEIQ_PERF_DELAY_MS: delayMs,
    },
  });
  server.stdout!.on("data", (chunk: Buffer) => {
    dbCalls += chunk.toString().split("\n").filter((line) => line.startsWith("perf-db ")).length;
  });
  for (let i = 0; i < 60; i += 1) {
    if (await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)) break;
    await sleep(500);
  }
  return () => {
    if (process.platform === "win32" && server.pid) spawnSync("taskkill", ["/pid", String(server.pid), "/t", "/f"], { stdio: "ignore" });
    else server.kill("SIGTERM");
  };
}

async function seed() {
  fs.mkdirSync(seedDir, { recursive: true });
  const stop = await startServer(seedDir, "0");
  try {
    let token = "";
    const api = async <T>(url: string, body?: unknown) => {
      const res = await fetch(BASE + url, {
        method: body ? "POST" : "GET",
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = (await res.json()) as T;
      if (!res.ok) throw new Error(`${url} ${res.status} ${JSON.stringify(data)}`);
      return data;
    };
    token = (
      await api<{ token: string }>("/api/auth/signup", {
        email: "perf@siteiq.test",
        name: "Perf",
        password: `Perf-${crypto.randomUUID()}`,
        workspaceName: "Perf",
      })
    ).token;
    const projectId =
      (await api<{ projects: Array<{ id: string }> }>("/api/projects")).projects[0]?.id ??
      (await api<{ project: { id: string } }>("/api/projects", { name: "Perf project" })).project.id;
    const websites: string[] = [];
    for (const [name, at] of [["Shop", "/site-a"], ["Pricing", "/site-a/pricing"], ["Signup", "/site-a/signup"], ["Status", "/monitor-target"]]) {
      const { website } = await api<{ website: { id: string } }>("/api/websites", {
        projectId,
        name,
        url: `http://127.0.0.1:4100${at}`,
        isAuthorized: true,
        ownershipConfirmed: true,
      });
      websites.push(website.id);
    }
    for (let round = 0; round < 3; round += 1) {
      for (const websiteId of websites) {
        const { run } = await api<{ run: { id: string } }>("/api/runs", { websiteId });
        for (;;) {
          const { run: now } = await api<{ run: { status: string } }>(`/api/runs/${run.id}`);
          if (["completed", "failed", "stopped"].includes(now.status)) break;
          await sleep(500);
        }
        console.log(`seeded test ${round * websites.length + websites.indexOf(websiteId) + 1}`);
      }
    }
    const { competitor } = await api<{ competitor: { id: string } }>("/api/competitors", { name: "Rival", url: "http://127.0.0.1:4100/competitor" });
    await api(`/api/competitors/${competitor.id}/snapshot`, {});
    const { config } = await api<{ config: { id: string } }>("/api/monitoring", { name: "Status page", websiteId: websites[3], checkType: "uptime" });
    await api(`/api/monitoring/${config.id}/run`, {});
    await api("/api/reports", { title: "Monthly health", reportType: "executive" });
    await sleep(3000);
    fs.writeFileSync(path.join(seedDir, "token"), token);
  } finally {
    stop();
    await sleep(1000);
  }
}

/** What must be on screen for a page to count as usable, beyond its heading. */
const READY: Record<string, string> = {
  "/app/settings/workspace": "main input[value]:not([value=''])",
};

const STEPS: Array<[label: string, href: string]> = [
  ["Home → Websites", "/app/projects"],
  ["Websites → Tests", "/app/testing"],
  ["Tests → Monitoring", "/app/monitoring"],
  ["Monitoring → Competitors", "/app/competitors"],
  ["Competitors → Reports", "/app/reports"],
  ["Reports → Home (seen)", "/app"],
  ["Home → Websites (seen)", "/app/projects"],
  ["Websites → Reports (seen)", "/app/reports"],
  ["Reports → Settings", "/app/settings/workspace"],
];

async function openFromHeader(page: Page, href: string) {
  if (href.startsWith("/app/settings")) await page.getByRole("button", { name: "Account", exact: true }).click();
  const link = page.locator(`header a[href="${href}"]`).filter({ visible: true }).last();
  const calls = dbCalls;
  // A person rests on a link for a moment before pressing it.
  if (HOVER_MS) {
    await link.hover();
    await sleep(HOVER_MS);
  }
  await page.evaluate(
    ({ href, ready }) => {
      const state = { start: 0, first: 0, done: 0 };
      (window as unknown as { __nav: typeof state }).__nav = state;
      const check = () => {
        const main = document.querySelector("main");
        const loading = main?.querySelector('[role="status"] > .sr-only');
        if (!state.done && location.pathname === href && !loading && main?.querySelector("h1") && (!ready || main.querySelector(ready))) {
          state.done = performance.now();
        }
      };
      const watch = new MutationObserver((changes) => {
        if (!state.start) return;
        if (!state.first && changes.some((c) => c.type === "childList" || c.attributeName === "aria-current")) state.first = performance.now();
        check();
      });
      watch.observe(document.body, { subtree: true, childList: true, attributes: true });
      addEventListener("click", () => (state.start = performance.now()), { capture: true, once: true });
    },
    { href, ready: READY[href] ?? "" }
  );
  await link.click();
  await page.waitForFunction(() => (window as unknown as { __nav: { done: number } }).__nav.done > 0);
  const nav = await page.evaluate(() => (window as unknown as { __nav: { start: number; first: number; done: number } }).__nav);
  // Let background requests finish, so their database calls are counted with this click.
  await sleep(1000);
  return { first: (nav.first || nav.done) - nav.start, done: nav.done - nav.start, calls: dbCalls - calls };
}

async function main() {
  const fixtures = await startFixtureServer();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "siteiq-perf-run-"));
  let stop: (() => void) | null = null;
  let browser: Browser | null = null;
  try {
    if (!fs.existsSync(path.join(seedDir, "token"))) await seed();
    fs.cpSync(seedDir, dir, { recursive: true });
    const token = fs.readFileSync(path.join(dir, "token"), "utf8");
    stop = await startServer(dir, process.env.PERF_DB_DELAY_MS ?? "25");
    const edge = (browser = await chromium.launch({ channel: "msedge" }));

    const open = async () => {
      const context = await edge.newContext({ viewport: { width: 1440, height: 900 } });
      await context.addCookies([{ name: "siteiq_session", value: token, url: BASE }]);
      // The TypeScript runner wraps named functions in a helper the page does not have.
      await context.addInitScript("window.__name = (fn) => fn");
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: LATENCY_MS, downloadThroughput: -1, uploadThroughput: -1 });
      return { context, page };
    };

    console.log(`browser latency ${LATENCY_MS} ms, database delay ${process.env.PERF_DB_DELAY_MS ?? "25"} ms per call, hover ${HOVER_MS} ms, median of ${ROUNDS}\n`);
    console.log("Full page load".padEnd(28) + "server ms  load ms  DB calls  HTML KB  script KB");
    for (const route of ["/app", "/app/projects", "/app/testing", "/app/monitoring", "/app/reports"]) {
      const rows: Array<{ ttfb: number; load: number; calls: number; html: number; script: number }> = [];
      for (let i = 0; i < ROUNDS; i += 1) {
        const { context, page } = await open();
        const calls = dbCalls;
        await page.goto(BASE + route, { waitUntil: "load" });
        await sleep(1200);
        const timing = await page.evaluate(() => {
          const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
          const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
          return {
            ttfb: nav.responseStart,
            load: nav.loadEventEnd,
            html: nav.decodedBodySize / 1024,
            script: resources.filter((r) => r.name.endsWith(".js")).reduce((s, r) => s + r.decodedBodySize, 0) / 1024,
          };
        });
        rows.push({ ...timing, calls: dbCalls - calls });
        await context.close();
      }
      const col = (key: keyof (typeof rows)[number]) => String(Math.round(median(rows.map((r) => r[key]))));
      console.log(route.padEnd(28) + col("ttfb").padStart(9) + col("load").padStart(9) + col("calls").padStart(10) + col("html").padStart(9) + col("script").padStart(11));
    }

    const results = STEPS.map(() => [] as Array<{ first: number; done: number; calls: number }>);
    for (let i = 0; i < ROUNDS; i += 1) {
      const { context, page } = await open();
      await page.goto(`${BASE}/app`, { waitUntil: "load" });
      await sleep(1500);
      for (const [index, [, href]] of STEPS.entries()) results[index]!.push(await openFromHeader(page, href));
      await context.close();
    }
    console.log("\n" + "Click".padEnd(28) + "first change ms  content ms  DB calls");
    for (const [index, [label]] of STEPS.entries()) {
      const col = (key: "first" | "done" | "calls") => String(Math.round(median(results[index]!.map((r) => r[key]))));
      console.log(label.padEnd(28) + col("first").padStart(15) + col("done").padStart(12) + col("calls").padStart(10));
    }
  } finally {
    // An open browser would keep the script, and its test site, running after a failure.
    await browser?.close();
    stop?.();
    fixtures.close();
    await sleep(1000);
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
