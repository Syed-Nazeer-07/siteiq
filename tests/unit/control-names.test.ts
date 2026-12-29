import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { controlNames } from "@/lib/browser/control-names";
import { findCachedChromiumExecutable } from "@/lib/browser/playwright-provider";
import { checkDestructiveControl, isSafeUnpromptedControl } from "@/lib/security/action-guard";

describe.skipIf(!findCachedChromiumExecutable())("reading what a control is called", () => {
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    browser = await chromium.launch({ executablePath: findCachedChromiumExecutable() ?? undefined });
    page = await browser.newPage();
  }, 60_000);
  afterAll(async () => {
    await browser.close();
  }, 60_000);

  const names = async (html: string) => {
    await page.setContent(`<!doctype html><body>${html}</body>`);
    return page.locator("#x").evaluate(controlNames);
  };

  it.each([
    ["its text, whatever its value", `<button id="x" value="1">Delete account</button>`],
    ["its text, whatever its label says", `<button id="x" aria-label="Close">Delete account</button>`],
    ["its label", `<button id="x" aria-label="Delete account">x</button>`],
    ["another element's text", `<span id="l">Delete account</span><button id="x" aria-labelledby="l">x</button>`],
    ["a picture's alt text", `<button id="x"><img alt="Delete account" src="data:,"></button>`],
    ["text and a picture together", `<a id="x" href="#">Delete <img alt="account" src="data:,"></a>`],
    ["an icon's label", `<button id="x"><svg aria-label="Delete account"></svg></button>`],
    ["an icon's title", `<button id="x"><i title="Delete account">x</i></button>`],
    ["its own title", `<button id="x" title="Delete account">x</button>`],
    ["an input's value", `<input id="x" type="submit" value="Delete account">`],
    ["an image button's alt text", `<input id="x" type="image" alt="Delete account" src="data:,">`],
    ["the label around it", `<label>Delete account <input id="x" type="checkbox"></label>`],
    ["text split into blocks", `<div role="button" id="x"><div>Send</div><div>message</div></div>`],
    ["text added by CSS", `<style>#x::before { content: "Delete account" }</style><button id="x"></button>`],
  ])("sees a destructive name in %s", async (_how, html) => {
    expect(checkDestructiveControl(await names(html)).blocked).toBe(true);
  });

  it("reads several referenced elements as one name", async () => {
    const found = await names(
      `<span id="a">Delete</span><span id="b">account</span><button id="x" aria-labelledby="a b">x</button>`
    );
    expect(found).toContain("Delete account");
    expect(checkDestructiveControl(found).blocked).toBe(true);
  });

  it("sees a destructive word at the end of a very long name", async () => {
    const found = await names(`<button id="x" aria-label="${"A".repeat(201)} Delete account">x</button>`);
    expect(checkDestructiveControl(found).blocked).toBe(true);
    expect(isSafeUnpromptedControl(found)).toBe(false);
  });

  it("lets the automatic scan press an ordinary button", async () => {
    expect(isSafeUnpromptedControl(await names(`<button id="x" value="1">Show details</button>`))).toBe(true);
  });

  it.each([
    ["no name", `<button id="x" value="3"><svg></svg></button>`],
    ["one harmless and one risky name", `<button id="x" aria-label="Close">Log out</button>`],
  ])("keeps the automatic scan away from a button with %s", async (_what, html) => {
    expect(isSafeUnpromptedControl(await names(html))).toBe(false);
  });
});
