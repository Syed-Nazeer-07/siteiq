import { mkdtempSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findCachedChromiumExecutable, PlaywrightBrowserProvider } from "@/lib/browser/playwright-provider";
import { getDb, resetDbForTests } from "@/lib/db";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpEqgAAAABJRU5ErkJggg==",
  "base64"
);

const page = (body: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">` +
  `<title>Fixture</title><link rel="icon" href="data:,"></head><body>${body}</body></html>`;

/** A tall page with one good and one missing lazy image far below the fold, and a link to a second page. */
const server = http.createServer((req, res) => {
  if (req.url === "/ok.png") {
    res.writeHead(200, { "Content-Type": "image/png" }).end(PNG);
  } else if (req.url === "/pricing") {
    res.writeHead(200, { "Content-Type": "text/html" }).end(page("<h1>Pricing</h1>"));
  } else if (req.url === "/signup") {
    res.writeHead(200, { "Content-Type": "text/html" }).end(
      page(
        `<h1>Join</h1><button>Sign up</button><button onclick="this.after('Menu')">Open menu</button>` +
          `<button onclick="this.after('bad')">Delete everything</button>`
      )
    );
  } else if (req.url === "/shop" || req.url === "/shop/cart") {
    // The same header button on both pages, and a dead one only on the second.
    const body =
      `<button onclick="this.after('Menu')">Open menu</button>` +
      (req.url === "/shop" ? `<a href="/shop/cart">Cart</a>` : `<button>Apply coupon</button>`);
    res.writeHead(200, { "Content-Type": "text/html" }).end(page(`<h1>Shop</h1>${body}`));
  } else if (req.url === "/many") {
    const buttons = Array.from({ length: 23 }, (_, i) => `<button onclick="this.after('.')">Panel ${i}</button>`);
    res.writeHead(200, { "Content-Type": "text/html" }).end(page(`<h1>Many</h1>${buttons.join("")}`));
  } else if (req.url === "/app") {
    // A link the page handles itself, without loading a new document.
    res.writeHead(200, { "Content-Type": "text/html" }).end(
      page(`<h1>App</h1><a href="/pricing" onclick="history.pushState({}, '', '/pricing'); return false">Pricing</a>`)
    );
  } else if (req.url === "/") {
    res.writeHead(200, { "Content-Type": "text/html" }).end(
      page(
        `<h1>Home</h1><p><a href="#more">More</a> <a href="/pricing">Pricing</a></p><div style="height:9000px"></div>` +
          `<img loading="lazy" alt="good" width="10" height="10" src="/ok.png">` +
          `<img loading="lazy" alt="gone" width="10" height="10" src="/missing.png">`
      )
    );
  } else {
    res.writeHead(404).end();
  }
});

describe.skipIf(!findCachedChromiumExecutable())("a real browser run", () => {
  let base = "";

  beforeAll(async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "siteiq-run-"));
    process.env.SITEIQ_FORCE_LOCAL_DB = "1";
    process.env.SITEIQ_DB_PATH = path.join(dir, "db.sqlite");
    process.env.SITEIQ_STORAGE_DIR = path.join(dir, "storage");
    process.env.SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS = "127.0.0.1";
    process.env.SITEIQ_AI_PROVIDER = "deterministic";
    resetDbForTests();
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
  });

  afterAll(() => {
    server.close();
  });

  it("records what it clicked on the frame it clicked, and only reports truly broken images", async () => {
    const db = getDb();
    const user = await db.createUser({ email: "run@example.test", name: "Run", password_hash: null });
    const ws = await db.createWorkspace({ name: "Run", slug: "run", owner_id: user.id });
    const project = await db.createProject({ workspace_id: ws.id, name: "P" });
    const website = await db.createWebsite({
      workspace_id: ws.id,
      project_id: project.id,
      name: "Fixture",
      url: base,
      is_authorized: false,
      ownership_confirmed: false,
    });
    const run = await db.createTestRun({
      workspace_id: ws.id,
      project_id: project.id,
      website_id: website.id,
      mode: "auto",
      target_url: base,
    });

    const result = await new PlaywrightBrowserProvider().executeTestRun({ run, website, testCases: [] });
    expect(result.status).toBe("completed");

    const findings = await db.listFindingsForRun(ws.id, run.id);
    const images = findings.filter((f) => f.category === "broken_image");
    expect(images.map((f) => f.title)).toEqual(["Broken image asset: /missing.png"]);

    const steps = await db.listExecutionSteps(ws.id, run.id);
    expect(steps.map((s) => s.action)).toContain("scroll");
    // A jump within the home page is not a second page.
    expect(steps.filter((s) => s.action === "navigate").map((s) => s.target)).toEqual([base, `${base}pricing`]);

    const click = steps.find((s) => s.action === "click")!;
    expect(click.meta_json?.url).toBe(base);
    const box = click.meta_json!.box!;
    expect(click.cursor_x).toBeGreaterThanOrEqual(box.x);
    expect(click.cursor_x).toBeLessThanOrEqual(box.x + box.width);
    expect(click.screenshot_id).toBeTruthy();

    // Checks that only read the page never claim a pointer.
    expect(steps.filter((s) => s.action.startsWith("audit_")).every((s) => s.cursor_x === null)).toBe(true);
  }, 90_000);

  const signupRun = async (slug: string, mode: "auto" | "nl", nl_prompt?: string, start = "signup") => {
    const db = getDb();
    const user = await db.createUser({ email: `${slug}@example.test`, name: slug, password_hash: null });
    const ws = await db.createWorkspace({ name: slug, slug, owner_id: user.id });
    const project = await db.createProject({ workspace_id: ws.id, name: "P" });
    const website = await db.createWebsite({
      workspace_id: ws.id,
      project_id: project.id,
      name: "Fixture",
      url: `${base}${start}`,
      is_authorized: true,
      ownership_confirmed: true,
    });
    const run = await db.createTestRun({
      workspace_id: ws.id,
      project_id: project.id,
      website_id: website.id,
      mode,
      nl_prompt,
      target_url: `${base}${start}`,
    });
    await new PlaywrightBrowserProvider().executeTestRun({ run, website, testCases: [] });
    const findings = await db.listFindingsForRun(ws.id, run.id);
    return {
      verdict: (await db.getTestRun(ws.id, run.id))?.metrics_json?.verdict,
      dead: findings.filter((f) => f.category === "broken_button").map((f) => f.title),
      steps: await db.listExecutionSteps(ws.id, run.id),
    };
  };

  it("finds the button that does nothing during an automatic scan", async () => {
    const { dead, steps } = await signupRun("auto-dead", "auto");
    expect(dead).toEqual(['Button does nothing: "Sign up"']);
    expect(steps.find((s) => s.action === "audit_buttons")?.detail).toBe(
      "Pressed 2 buttons. 1 did nothing. Not pressed: 1 with a risky or missing name."
    );
  }, 90_000);

  it("presses buttons on every scanned page, and a repeated one only once", async () => {
    const { dead, steps } = await signupRun("auto-pages", "auto", undefined, "shop");
    expect(dead).toEqual(['Button does nothing: "Apply coupon"']);
    expect(steps.filter((s) => s.action === "audit_buttons").map((s) => s.detail)).toEqual([
      "Pressed 1 button. 0 did nothing.",
      "Pressed 1 button. 1 did nothing. Not pressed: 1 already pressed on an earlier page.",
    ]);
  }, 90_000);

  it("says so when there are more buttons than the limit, and does not pass the run", async () => {
    const { steps, verdict } = await signupRun("auto-many", "auto", undefined, "many");
    const step = steps.find((s) => s.action === "audit_buttons")!;
    expect(step.detail).toBe("Pressed 20 buttons. 0 did nothing. Not pressed: 3 over the limit of 20 per run.");
    expect(step.status).toBe("skipped");
    expect(verdict).toBe("incomplete");
  }, 180_000);

  it("does not say a link failed when the page changed address itself", async () => {
    const { steps } = await signupRun("auto-app", "auto", undefined, "app");
    expect(steps.find((s) => s.action === "click")?.detail).toBe(`Clicked the link to ${base}pricing`);
  }, 90_000);

  it("fails a scripted click that does nothing", async () => {
    const { dead, steps } = await signupRun("nl-dead", "nl", "click the sign up button");
    expect(dead).toEqual(['Button does nothing: "sign up"']);
    expect(steps.find((s) => s.action === "result")?.status).toBe("failed");
  }, 90_000);
});
