import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkButtons } from "@/lib/browser/button-checks";
import { findCachedChromiumExecutable } from "@/lib/browser/playwright-provider";
import { hasSignInForm, signIn } from "@/lib/browser/run-helpers";

describe.skipIf(!findCachedChromiumExecutable())("what the scan presses", () => {
  let browser: Browser;

  beforeAll(async () => {
    browser = await chromium.launch({ executablePath: findCachedChromiumExecutable() ?? undefined });
  }, 60_000);
  afterAll(async () => {
    await browser.close();
  }, 60_000);

  const open = async (html: string) => {
    const page = await browser.newPage();
    const posted: string[] = [];
    await page.route("https://fixture.test/**", (route) => {
      if (route.request().method() === "POST") posted.push(route.request().url());
      return route.fulfill({ contentType: "text/html", body: `<!doctype html><body>${html}</body>` });
    });
    await page.goto("https://fixture.test/");
    return { page, posted };
  };

  const audit = async (html: string) => {
    const { page, posted } = await open(html);
    const steps: Array<{ status: string; detail: string; action: string }> = [];
    const findings: string[] = [];
    await checkButtons(
      {
        page,
        metrics: {},
        addFinding: (finding) => findings.push(finding.title),
        recordStep: async (step) => {
          steps.push(step);
          return null;
        },
        deadline: Date.now() + 60_000,
        halted: async () => false,
      },
      ["https://fixture.test/"]
    );
    await page.close();
    return { findings, posted, detail: steps.find((s) => s.action === "audit_buttons")?.detail };
  };

  it("does not press a button that submits a form it sits outside", async () => {
    const { posted, detail } = await audit(`<form id="f" method="post" action="/join"></form><button form="f">Join</button>`);
    expect(posted).toEqual([]);
    expect(detail).toBe("Pressed 0 buttons. 0 did nothing. Not pressed: 1 inside a form.");
  }, 60_000);

  it("presses both of two buttons that look alike", async () => {
    const script = `<script>document.querySelector("button").onclick = () => document.body.append("opened")</script>`;
    const { findings } = await audit(`<button>Open details</button><button>Open details</button>${script}`);
    expect(findings).toEqual(['Button does nothing: "Open details"']);
  }, 60_000);

  it("never fills or presses a sign-in form whose button deletes the account", async () => {
    const { page, posted } = await open(
      `<form method="post" action="/gone"><input type="email" aria-label="Email">` +
        `<input type="password" aria-label="Password"><button>Delete account</button></form>`
    );
    expect(await hasSignInForm(page)).toBe(false);
    const steps: string[] = [];
    const outcome = await signIn(
      page,
      { email: "demo@example.test", password: "demo-pass" },
      async (step) => {
        steps.push(`${step.action} ${step.status}`);
        return null;
      },
      async () => ({ screenshotId: null, width: 0, height: 0, url: "", title: "" })
    );
    expect(outcome).toBe("refused");
    expect(steps).toEqual(["safety_guard skipped"]);
    expect(await page.getByLabel("Password").inputValue()).toBe("");
    expect(posted).toEqual([]);
    await page.close();
  }, 60_000);
});
