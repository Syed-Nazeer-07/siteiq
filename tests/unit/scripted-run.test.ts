import { mkdtempSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findCachedChromiumExecutable, PlaywrightBrowserProvider } from "@/lib/browser/playwright-provider";
import { getDb, resetDbForTests } from "@/lib/db";
import { encryptSecretJson } from "@/lib/security/redactor";

const form = (attributes: string, extra = "") =>
  `<form ${attributes}><input type="email" name="email"><button>Join</button></form>${extra}`;
const login = (onsubmit: string) =>
  `<form onsubmit="${onsubmit}"><input type="email" name="email"><input type="password" name="password">` +
  `<button type="submit">Sign in</button></form>`;

const PAGES: Record<string, string> = {
  "/": `<h1>Home</h1><button onclick="this.after('Menu')">Open menu</button>`,
  "/pricing": `<h1>Pricing</h1>`,
  "/disguised":
    `<button value="1" onclick="this.after('Gone')">Delete account</button>` +
    `<button onclick="this.after('Gone')"><img alt="Delete workspace" src="data:,"></button>` +
    `<span id="l">Delete project</span><button aria-labelledby="l" onclick="this.after('Gone')">x</button>`,
  "/icons":
    `<button aria-label="Open cart" onclick="this.after('Cart')">+</button>` +
    `<button aria-label="Delete account" onclick="this.after('Gone')">x</button>`,
  "/linked": `<h1>Home</h1><a href="/missing">Broken</a>`,
  // Mentions "error" but never checks the address.
  "/unchecked": `<p>Read our error policy</p>${form('novalidate onsubmit="return false"')}`,
  "/native": form(""),
  "/scripted": form(
    `novalidate onsubmit="document.querySelector('#m').textContent='Please enter a valid email';return false"`,
    `<p id="m"></p>`
  ),
  "/login-rejects": login("return false"),
  "/login-works": login("document.body.textContent='Welcome';return false"),
  "/search": `<label for="q">Search words</label><input id="q">`,
  "/before-slow": `<a href="/slow">Next</a>`,
  "/slow": `<label for="c">Code</label><input id="c">`,
};

const server = http.createServer(async (req, res) => {
  if (req.url === "/slow") await new Promise((done) => setTimeout(done, 6000));
  const body = PAGES[req.url?.split("?")[0] ?? ""];
  if (body === undefined) return res.writeHead(404, { "Content-Type": "text/html" }).end("<h1>Not found</h1>");
  res
    .writeHead(200, { "Content-Type": "text/html" })
    .end(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">` +
        `<title>Fixture</title><link rel="icon" href="data:,"></head><body>${body}</body></html>`
    );
});

describe.skipIf(!findCachedChromiumExecutable())("a scripted run tells the truth", () => {
  let base = "";
  let count = 0;

  beforeAll(async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "siteiq-scripted-"));
    process.env.SITEIQ_FORCE_LOCAL_DB = "1";
    process.env.SITEIQ_DB_PATH = path.join(dir, "db.sqlite");
    process.env.SITEIQ_STORAGE_DIR = path.join(dir, "storage");
    process.env.SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS = "127.0.0.1";
    process.env.SITEIQ_AI_PROVIDER = "deterministic";
    resetDbForTests();
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });

  afterAll(() => {
    server.close();
  });

  const run = async (pagePath: string, prompt: string) => {
    const db = getDb();
    const slug = `scripted-${(count += 1)}`;
    const user = await db.createUser({ email: `${slug}@example.test`, name: slug, password_hash: null });
    const ws = await db.createWorkspace({ name: slug, slug, owner_id: user.id });
    const project = await db.createProject({ workspace_id: ws.id, name: "P" });
    const website = await db.createWebsite({
      workspace_id: ws.id,
      project_id: project.id,
      name: "Fixture",
      url: base + pagePath,
      is_authorized: true,
      ownership_confirmed: true,
      encrypted_credentials: encryptSecretJson({ email: "t@example.test", password: "fixture-only" }),
    });
    const created = await db.createTestRun({
      workspace_id: ws.id,
      project_id: project.id,
      website_id: website.id,
      mode: "nl",
      nl_prompt: prompt,
      target_url: base + pagePath,
    });
    await new PlaywrightBrowserProvider().executeTestRun({ run: created, website, testCases: [] });
    const saved = (await db.getTestRun(ws.id, created.id))!;
    const steps = await db.listExecutionSteps(ws.id, created.id);
    return {
      verdict: saved.metrics_json?.verdict,
      steps,
      status: (action: string) => steps.filter((s) => s.action === action).map((s) => s.status),
      findings: (await db.listFindingsForRun(ws.id, created.id)).map((f) => f.category),
    };
  };

  it("passes a run whose every step worked", async () => {
    const r = await run("/", "click Open menu");
    expect(r.verdict).toBe("passed");
  }, 60_000);

  it("is incomplete when a part was not understood", async () => {
    const r = await run("/", "click Open menu and then make sure the total is correct");
    expect(r.status("not_understood")).toEqual(["skipped"]);
    expect(r.verdict).toBe("incomplete");
  }, 60_000);

  it("fails when the link is missing, even though the address exists", async () => {
    const r = await run("/", "go to pricing");
    expect(r.status("navigate_link")).toEqual(["failed"]);
    expect(r.verdict).toBe("failed");
  }, 60_000);

  it("fails when the opened page does not exist", async () => {
    const r = await run("/", "open /nope");
    expect(r.status("goto")).toEqual(["passed", "failed"]);
    expect(r.verdict).toBe("failed");
  }, 60_000);

  it("fails and records a finding when a field is missing", async () => {
    const r = await run("/", "fill coupon with SAVE10");
    expect(r.findings).toContain("missing_field");
    expect(r.verdict).toBe("failed");
  }, 60_000);

  it("finds a field by its label", async () => {
    const r = await run("/search", "fill Search words with shoes");
    expect(r.status("fill")).toEqual(["passed"]);
  }, 60_000);

  it("waits for a slow page before the next step", async () => {
    const r = await run("/before-slow", "click Next, fill Code with 1234");
    expect(r.status("fill")).toEqual(["passed"]);
    expect(r.verdict).toBe("passed");
  }, 60_000);

  it("clicks an icon button by its label", async () => {
    const r = await run("/icons", "click Open cart");
    expect(r.verdict).toBe("passed");
  }, 60_000);

  it("will not press a destructive control it happens to match", async () => {
    const r = await run("/icons", "click account");
    expect(r.status("safety_guard")).toEqual(["skipped"]);
    expect(r.status("click")).toEqual([]);
  }, 60_000);

  it.each(["account", "workspace", "project"])(
    "will not press a button that deletes the %s, however it is named",
    async (thing) => {
      const r = await run("/disguised", `click ${thing}`);
      expect(r.status("safety_guard")).toEqual(["skipped"]);
      expect(r.status("click")).toEqual([]);
    },
    60_000
  );

  it("checks links when asked to", async () => {
    const r = await run("/linked", "check for broken links");
    expect(r.findings).toContain("broken_link");
    expect(r.verdict).toBe("failed");
  }, 60_000);

  it.each([
    ["/unchecked", "failed"],
    ["/native", "passed"],
    ["/scripted", "passed"],
  ])("judges email validation on %s as %s", async (pagePath, outcome) => {
    const r = await run(pagePath, "check invalid email validation");
    expect(r.status("check_email_validation")).toEqual([outcome]);
    expect(r.verdict).toBe(outcome);
  }, 60_000);

  it("does not claim a sign-in it cannot confirm", async () => {
    const rejected = await run("/login-rejects", "log in");
    expect(rejected.status("login_flow")).toEqual(["skipped"]);
    expect(rejected.verdict).toBe("incomplete");
    const accepted = await run("/login-works", "log in");
    expect(accepted.status("login_flow")).toEqual(["passed"]);
  }, 90_000);

  it("says so when there is no sign-in form", async () => {
    const r = await run("/", "log in");
    expect(r.status("login_flow")).toEqual(["skipped"]);
    expect(r.verdict).toBe("incomplete");
  }, 60_000);
});
