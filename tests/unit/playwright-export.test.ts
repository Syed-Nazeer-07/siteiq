import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findCachedChromiumExecutable, PlaywrightBrowserProvider } from "@/lib/browser/playwright-provider";
import { getDb, resetDbForTests } from "@/lib/db";
import { buildPlaywrightTest } from "@/lib/export/playwright-test";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpEqgAAAABJRU5ErkJggg==",
  "base64"
);

/** The same page, broken until `fixed` is set. */
let fixed = false;
/** Each thing here is fixed in a way that does not put the old text or address back. */
const hard = () =>
  `<!doctype html><link rel="icon" href="data:,"><title>Hard</title><p id="clock"></p>` +
  `<script>setInterval(() => (document.getElementById("clock").textContent = Date.now()), 100)</script>` +
  (fixed
    ? `<button onclick="this.after('done')">Go</button><input name="coupon"><button onclick="this.after('in')">Sign</button>` +
      `<a href="/about">About us</a><img src="/photo.png" alt="map">`
    : `<button>Go</button><label>Coupon <input type="checkbox"></label><button>Design</button>` +
      `<a href="/abut">About us</a><img src="/gone.png" alt="map">` +
      `<script>throw new Error("request.get(x) is not a function")</script>`);

const server = http.createServer((req, res) => {
  if (req.url === "/hard") {
    res.writeHead(200, { "Content-Type": "text/html" }).end(hard());
  } else if (req.url === "/") {
    res.writeHead(200, { "Content-Type": "text/html" }).end(
      `<!doctype html><html lang="en"><head><title>Shop</title><link rel="icon" href="data:,">` +
        `<meta name="viewport" content="width=device-width"></head><body><main><h1>Shop</h1>` +
        `<a href="/about">About</a> <img src="/photo.png" alt="photo">` +
        `<button ${fixed ? `onclick="this.after('Welcome')"` : ""}>Sign up</button>` +
        `${fixed ? "" : "<script>throw new Error('cart is undefined')</script>"}</main></body></html>`
    );
  } else if (fixed && req.url === "/photo.png") {
    res.writeHead(200, { "Content-Type": "image/png" }).end(PNG);
  } else if (fixed && req.url === "/about") {
    res.writeHead(200, { "Content-Type": "text/html" }).end("<!doctype html><title>About</title><h1>About</h1>");
  } else {
    res.writeHead(404).end();
  }
});

describe("exporting a run as a Playwright test", () => {
  it("never lets text from the tested site become code", () => {
    const hostile = `x"); process.exit(1); //\nprocess.exit(2)`;
    const { code } = buildPlaywrightTest([
      { category: "broken_button", title: `Button does nothing: "${hostile}"`, page_url: "https://a.test/", evidence_json: {} },
      { category: "accessibility", title: `bad\nprocess.exit(3)`, page_url: "https://a.test/", evidence_json: {} },
    ]);
    expect(code.split("\n").filter((line) => line.startsWith("process.exit"))).toEqual([]);
    expect(code).toContain("// Not exported, check by hand: bad process.exit(3)");
  });

  it("exports nothing for a link to a non-web address", () => {
    const finding = { category: "broken_button", title: `Button does nothing: "a"`, page_url: "file:///x", evidence_json: {} };
    expect(buildPlaywrightTest([finding]).tests).toBe(0);
  });
});

describe.skipIf(!findCachedChromiumExecutable())("an exported test", () => {
  const dir = path.resolve(".export-test-tmp");

  beforeAll(async () => {
    const data = mkdtempSync(path.join(tmpdir(), "siteiq-export-"));
    process.env.SITEIQ_FORCE_LOCAL_DB = "1";
    process.env.SITEIQ_DB_PATH = path.join(data, "db.sqlite");
    process.env.SITEIQ_STORAGE_DIR = path.join(data, "storage");
    process.env.SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS = "127.0.0.1";
    process.env.SITEIQ_AI_PROVIDER = "deterministic";
    resetDbForTests();
    mkdirSync(dir, { recursive: true });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  });
  afterAll(() => {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });

  /** Runs the exported file with the real Playwright runner and returns how many passed and failed. */
  const playwright = async () => {
    const args = [path.resolve("node_modules/@playwright/test/cli.js"), "test", "-c", path.join(dir, "config.mjs")];
    const { stdout } = await promisify(execFile)(process.execPath, [...args, "--reporter=json"], {
      timeout: 240_000,
    }).catch((err: { stdout: string }) => err);
    const { stats } = JSON.parse(stdout) as { stats: { expected: number; unexpected: number } };
    return { passed: stats.expected, failed: stats.unexpected };
  };

  it("fails while the problems are there and passes once they are fixed", async () => {
    const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
    const db = getDb();
    const user = await db.createUser({ email: "x@example.test", name: "X", password_hash: null });
    const ws = await db.createWorkspace({ name: "X", slug: "x", owner_id: user.id });
    const project = await db.createProject({ workspace_id: ws.id, name: "P" });
    const website = await db.createWebsite({
      workspace_id: ws.id,
      project_id: project.id,
      name: "Shop",
      url,
      is_authorized: true,
      ownership_confirmed: true,
    });
    const run = await db.createTestRun({
      workspace_id: ws.id,
      project_id: project.id,
      website_id: website.id,
      mode: "auto",
      target_url: url,
    });
    await new PlaywrightBrowserProvider().executeTestRun({ run, website, testCases: [] });

    const { code, tests } = buildPlaywrightTest(await db.listFindingsForRun(ws.id, run.id));
    expect(tests).toBeGreaterThanOrEqual(4);
    writeFileSync(path.join(dir, "exported.spec.ts"), code);
    writeFileSync(
      path.join(dir, "config.mjs"),
      `export default { testDir: ".", outputDir: "./results", timeout: 20000, expect: { timeout: 4000 }, ` +
        `use: { launchOptions: { executablePath: ${JSON.stringify(findCachedChromiumExecutable())} } } };`
    );

    expect(await playwright()).toEqual({ passed: 0, failed: tests });
    fixed = true;
    expect(await playwright()).toEqual({ passed: tests, failed: 0 });
  }, 600_000);

  it("judges the fixed page, not the old names and addresses", async () => {
    const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const finding = (category: string, title: string, evidence_json: Record<string, unknown> = {}) => ({
      category,
      title,
      page_url: `${origin}/hard`,
      evidence_json,
    });
    const { code, tests } = buildPlaywrightTest([
      finding("broken_button", 'Button does nothing: "Go"'),
      finding("missing_field", 'Missing field: "coupon"'),
      finding("broken_button", 'Missing UI control: "sign"'),
      finding("broken_link", "Broken link (404): /abut", { href: `${origin}/abut`, text: "About us" }),
      finding("broken_image", "Broken image asset: /gone.png", { src: "/gone.png", alt: "map", index: 0 }),
      finding("js_error", "Uncaught JavaScript error: request.get(x)", { message: "request.get(x) is not a function" }),
    ]);
    expect(tests).toBe(6);
    writeFileSync(path.join(dir, "exported.spec.ts"), code);

    fixed = false;
    expect(await playwright()).toEqual({ passed: 0, failed: 6 });
    fixed = true;
    expect(await playwright()).toEqual({ passed: 6, failed: 0 });
  }, 240_000);
});
