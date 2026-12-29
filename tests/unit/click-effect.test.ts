import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { clickAndObserve } from "@/lib/browser/click-effect";
import { findCachedChromiumExecutable } from "@/lib/browser/playwright-provider";
import { isSafeUnpromptedClick } from "@/lib/security/action-guard";

/** Each entry is one control and what, if anything, it should be seen to do. */
const WORKING: Record<string, string> = {
  text: `<button onclick="document.body.append('hi')">go</button>`,
  attribute: `<button onclick="this.setAttribute('aria-expanded','true')">go</button>`,
  request: `<button onclick="fetch('/api')">go</button>`,
  link: `<button onclick="location.href='/next'">go</button>`,
  dialog: `<button onclick="alert('x')">go</button>`,
  popup: `<button onclick="window.open('/next')">go</button>`,
  popover: `<button popovertarget="p">go</button><div id="p" popover>menu</div>`,
  storage: `<button onclick="localStorage.setItem('theme','dark')">go</button>`,
  clipboard: `<button onclick="navigator.clipboard.writeText('x').catch(()=>{})">go</button>`,
  field: `<input><button onclick="document.querySelector('input').value='x'">go</button>`,
  delayed: `<button onclick="setTimeout(()=>document.body.append('hi'),1500)">go</button>`,
  scroll: `<button onclick="window.scrollTo(0,2000)">go</button><div style="height:4000px"></div>`,
  noisyBody:
    `<button onclick="document.body.append(document.createElement('dialog'))">go</button>` +
    `<script>setInterval(()=>{const s=document.createElement('span');document.body.append(s);s.remove()},100)</script>`,
  shadow: `<div id="h"></div><button onclick="root.textContent='x'">go</button><script>const root=document.getElementById('h').attachShadow({mode:'open'})</script>`,
};

const DEAD: Record<string, string> = {
  plain: `<button>go</button>`,
  emptyHandler: `<button onclick="void 0">go</button>`,
  noisyPage: `<p id="t"></p><button>go</button><script>setInterval(()=>t.textContent=Date.now(),100)</script>`,
  hoverOnly: `<button onmouseenter="document.body.append('tip')">go</button>`,
};

describe.skipIf(!findCachedChromiumExecutable())("what a click does", () => {
  let browser: Browser;

  beforeAll(async () => {
    browser = await chromium.launch({ executablePath: findCachedChromiumExecutable() ?? undefined });
  }, 60_000);
  afterAll(async () => {
    await browser.close();
  }, 60_000);

  const press = async (html: string) => {
    const context = await browser.newContext();
    await context.route("**/*", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: new URL(route.request().url()).pathname === "/" ? `<!doctype html><body>${html}</body>` : "ok",
      })
    );
    const page = await context.newPage();
    // Secure, or the browser offers the page no clipboard at all.
    await page.goto("https://fixture.test/");
    const effect = await clickAndObserve(page, page.locator("button"));
    await context.close();
    return effect;
  };

  it.concurrent.each(Object.entries(WORKING))("sees the effect of a %s button", async (_name, html) => {
    expect(await press(html)).not.toBeNull();
  }, 30_000);

  it("sees a copy to the clipboard", async () => {
    expect(await press(WORKING.clipboard!)).toBe("called writeText");
  }, 30_000);

  it.concurrent.each(Object.entries(DEAD))("reports a %s button as doing nothing", async (_name, html) => {
    expect(await press(html)).toBeNull();
  }, 30_000);
});

describe("which buttons the scan presses on its own", () => {
  it("skips unnamed and risky controls", () => {
    for (const label of ["", "Delete", "Log out", "Send", "Buy now", "Save changes"]) {
      expect(isSafeUnpromptedClick(label)).toBe(false);
    }
    expect(isSafeUnpromptedClick("Sign up")).toBe(true);
    expect(isSafeUnpromptedClick("Open menu")).toBe(true);
  });
});
