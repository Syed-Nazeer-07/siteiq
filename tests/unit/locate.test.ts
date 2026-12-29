import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findControl, findEmailField, findField } from "@/lib/browser/locate";
import { findCachedChromiumExecutable } from "@/lib/browser/playwright-provider";

describe.skipIf(!findCachedChromiumExecutable())("finding what an instruction names", () => {
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    browser = await chromium.launch({ executablePath: findCachedChromiumExecutable() ?? undefined });
    page = await browser.newPage();
  }, 60_000);
  afterAll(async () => {
    await browser.close();
  }, 60_000);

  /** The id of what was found in this page, or null. */
  const found = async (html: string, find: () => ReturnType<typeof findControl>) => {
    await page.setContent(`<!doctype html><body>${html}</body>`);
    const locator = await find();
    return locator ? await locator.getAttribute("id") : null;
  };
  const control = (html: string, name: string) => found(html, () => findControl(page, name));
  const field = (html: string, name: string) => found(html, () => findField(page, name));

  it.each([
    ["an icon button by its label", `<button id="x" aria-label="Close menu">×</button>`, "close menu"],
    ["a submit input by its value", `<input id="x" type="submit" value="Join now">`, "join now"],
    ["a picture link by its alt text", `<a id="x" href="/"><img alt="Home page" src="data:,"></a>`, "home page"],
    ["an icon button by its title", `<button id="x" title="Search"><svg></svg></button>`, "search"],
    ["a link with no address", `<a id="x" onclick="1">Menu</a>`, "menu"],
    ["'signup' written as two words", `<button id="x">Sign up</button>`, "signup"],
    ["'sign up' written with a hyphen", `<button id="x">Sign-up free</button>`, "sign up"],
  ])("finds %s", async (_what, html, name) => {
    expect(await control(html, name)).toBe("x");
  });

  it("prefers the control with exactly that name", async () => {
    const html = `<button id="other">Sign up for our newsletter</button><button id="x">Sign up</button>`;
    expect(await control(html, "sign up")).toBe("x");
  });

  it("does not take part of a word for the name", async () => {
    expect(await control(`<button id="other">Design</button>`, "sign")).toBeNull();
  });

  it("passes over a hidden copy", async () => {
    const html = `<a id="other" href="/" style="display:none">Pricing</a><a id="x" href="/">Pricing</a>`;
    expect(await control(html, "pricing")).toBe("x");
  });

  it.each([
    ["its label", `<label for="x">Full name</label><input id="x">`, "full name"],
    ["a labelling element", `<span id="l">Company</span><input id="x" aria-labelledby="l">`, "company"],
    ["its placeholder", `<input id="x" placeholder="Search products…">`, "search"],
    ["its name", `<input id="x" name="coupon_code">`, "coupon"],
  ])("finds a field by %s", async (_what, html, name) => {
    expect(await field(html, name)).toBe("x");
  });

  it("prefers a label over a name that only contains the word", async () => {
    const html = `<input id="other" name="nickname_hint"><label for="x">Name</label><input id="x">`;
    expect(await field(html, "name")).toBe("x");
  });

  it("finds an email field that is only labelled as one", async () => {
    const html =
      `<label><input type="checkbox" id="other">Email me news</label>` + `<label for="x">Email</label><input id="x">`;
    expect(await found(html, () => findEmailField(page))).toBe("x");
  });
});
