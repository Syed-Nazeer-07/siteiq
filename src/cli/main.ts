/** `siteiq <url>`: the app's test engine on a throwaway database, with an HTML report. */
import crypto from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { findCachedChromiumExecutable, PlaywrightBrowserProvider } from "@/lib/browser/playwright-provider";
import { getDb } from "@/lib/db";
import { buildPlaywrightTest } from "@/lib/export/playwright-test";
import { readArtifactBuffer } from "@/lib/storage";
import { renderReport } from "./report";

const USAGE = `Usage: siteiq <url> [--own] [--out <folder>]

  --own    You own this site or may test it: also press buttons and submit invalid
           input to its forms. Always on for localhost.
  --out    Where to write the report (default: siteiq-report)

Exit code: 0 passed, 1 problems found, 2 could not test, 3 not fully tested.`;

const LOCAL = new Set(["localhost", "127.0.0.1", "::1"]);

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      own: { type: "boolean", default: false },
      out: { type: "string", default: "siteiq-report" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const input = positionals[0];
  if (values.help || !input || positionals.length > 1) {
    console.log(USAGE);
    return values.help ? 0 : 2;
  }

  const scheme = /^(localhost|127\.0\.0\.1|\[::1\])([:/]|$)/i.test(input) ? "http://" : "https://";
  const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(input) ? input : scheme + input);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Only http and https addresses work.");
  if (!findCachedChromiumExecutable()) {
    throw new Error("No browser found. Install it once with: npx playwright install chromium");
  }

  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const own = values.own || LOCAL.has(host);
  const data = mkdtempSync(path.join(tmpdir(), "siteiq-cli-"));
  Object.assign(process.env, {
    SITEIQ_FORCE_LOCAL_DB: "1",
    SITEIQ_AI_PROVIDER: "deterministic",
    SITEIQ_DB_PATH: path.join(data, "db.sqlite"),
    SITEIQ_STORAGE_DIR: path.join(data, "storage"),
    // Random for this run only, so nothing is written into the current folder.
    SESSION_SECRET: crypto.randomBytes(32).toString("hex"),
    CREDENTIALS_ENCRYPTION_KEY: crypto.randomBytes(32).toString("hex"),
    SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS: LOCAL.has(host) ? host : "",
  });

  try {
    console.log(`Testing ${url.href}${own ? "" : " (read only: add --own to press buttons)"}`);
    const db = getDb();
    const user = await db.createUser({ email: "cli@siteiq.local", name: "CLI", password_hash: null });
    const workspace = await db.createWorkspace({ name: "CLI", slug: "cli", owner_id: user.id });
    const project = await db.createProject({ workspace_id: workspace.id, name: "CLI" });
    const website = await db.createWebsite({
      workspace_id: workspace.id,
      project_id: project.id,
      name: url.host,
      url: url.href,
      is_authorized: own,
      ownership_confirmed: own,
    });
    const run = await db.createTestRun({
      workspace_id: workspace.id,
      project_id: project.id,
      website_id: website.id,
      mode: "auto",
      target_url: url.href,
    });
    const result = await new PlaywrightBrowserProvider().executeTestRun({ run, website, testCases: [] });
    const saved = await db.getTestRun(workspace.id, run.id);
    if (result.status !== "completed") {
      console.error(`Could not test the site: ${saved?.summary || saved?.current_action || result.status}`);
      return 2;
    }

    const findings = await db.listFindingsForRun(workspace.id, run.id);
    const steps = await db.listExecutionSteps(workspace.id, run.id);
    // A site that never loaded has not been tested, whatever else was recorded.
    if (!steps.some((s) => s.action === "navigate" && s.status === "passed")) {
      console.error(`Could not load ${url.href}`);
      return 2;
    }

    let verdict = saved?.metrics_json?.verdict ?? "incomplete";
    const notes: string[] = [];
    if (!own) {
      notes.push("Buttons and forms were not tried. Add --own if you may test this site.");
      if (verdict === "passed") verdict = "incomplete";
    }
    const outcome = { passed: "Passed", failed: "Failed", incomplete: "Not fully tested" }[verdict];

    const images = new Map<string, string>();
    const wanted = new Set(findings.map((f) => f.screenshot_id));
    for (const shot of await db.listScreenshotsForRun(workspace.id, run.id)) {
      if (!wanted.has(shot.id)) continue;
      const buffer = await readArtifactBuffer(shot.storage_key);
      if (buffer) images.set(shot.id, `data:${shot.mime_type};base64,${buffer.toString("base64")}`);
    }

    const out = path.resolve(values.out);
    mkdirSync(out, { recursive: true });
    const spec = buildPlaywrightTest(findings);
    const specFile = spec.tests > 0 ? "siteiq.spec.ts" : null;
    // A test left from an earlier run would look like part of this one.
    if (specFile) writeFileSync(path.join(out, specFile), spec.code);
    else rmSync(path.join(out, "siteiq.spec.ts"), { force: true });
    const report = path.join(out, "report.html");
    writeFileSync(report, renderReport({ url: url.href, outcome, notes, findings, steps, images, specFile }));

    console.log(`\n${outcome}: ${findings.length} ${findings.length === 1 ? "problem" : "problems"}`);
    for (const f of findings) console.log(`  [${f.severity}] ${f.title}`);
    for (const note of notes) console.log(note);
    console.log(`\nReport: ${report}`);
    if (specFile) console.log(`Playwright test: ${path.join(out, specFile)}`);
    return { passed: 0, failed: 1, incomplete: 3 }[verdict];
  } finally {
    try {
      rmSync(data, { recursive: true, force: true });
    } catch {
      // Windows keeps the open database locked until the process ends.
    }
  }
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(2);
  }
);
