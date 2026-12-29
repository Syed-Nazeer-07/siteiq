import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findAccessibilityProblems } from "@/lib/browser/accessibility";
import { findCachedChromiumExecutable } from "@/lib/browser/playwright-provider";

const doc = (body: string, lang = 'lang="en"') =>
  `<!doctype html><html ${lang}><head><title>T</title></head><body>${body}</body></html>`;

describe.skipIf(!findCachedChromiumExecutable())("accessibility check", () => {
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    browser = await chromium.launch({ executablePath: findCachedChromiumExecutable() ?? undefined });
    page = await browser.newPage();
  }, 60_000);
  afterAll(async () => {
    await browser.close();
  }, 60_000);

  const check = async (html: string) => {
    await page.setContent(html);
    return findAccessibilityProblems(page);
  };

  it("finds nothing on a sound page", async () => {
    const html = doc(`<main><h1>Home</h1><label>Email <input></label><button>Send</button></main>`);
    expect((await check(html)).problems).toEqual([]);
  });

  it("names each broken rule with its severity and an element", async () => {
    const html = doc(
      `<h2>Sub</h2><h4>Deeper</h4><img src="data:,"><input><button></button>` +
        `<p style="color:#bbb;background:#fff">Faint</p>`,
      ""
    );
    const { problems } = await check(html);
    const found = Object.fromEntries(problems.map((p) => [p.rule, p.severity]));
    expect(found).toMatchObject({
      "html-has-lang": "medium",
      "image-alt": "high",
      label: "high",
      "button-name": "high",
      "color-contrast": "medium",
      "heading-order": "low",
      "page-has-heading-one": "low",
    });
    expect(problems.find((p) => p.rule === "image-alt")!.selector).toBe("img");
  });

  it("accepts a logo whose last letter is drawn", async () => {
    // The full name is there too, for screen readers only, as on SiteIQ's own header.
    const logo =
      `<a href="#" aria-label="Acme home"><span style="position:absolute;width:1px;height:1px;overflow:hidden">Acme</span>` +
      `<span>Acm</span><svg width="10" height="10"></svg></a>`;
    expect((await check(doc(`<main><h1>Home</h1>${logo}</main>`))).problems).toEqual([]);
  });

  it("still reports a label that leaves out the visible words", async () => {
    const button = `<button aria-label="Submit form">Send message</button>`;
    const { problems } = await check(doc(`<main><h1>Home</h1>${button}</main>`));
    expect(problems.map((p) => p.rule)).toEqual(["label-content-name-mismatch"]);
  });

  it("reports words given in a different order, icon or not", async () => {
    const button =
      `<button aria-label="Account delete"><span>Delete </span><span>account</span><svg width="10" height="10"></svg></button>`;
    const { problems } = await check(doc(`<main><h1>Home</h1>${button}</main>`));
    expect(problems.map((p) => p.rule)).toEqual(["label-content-name-mismatch"]);
  });

  it("names an element inside a shadow root with a selector that finds it", async () => {
    const html = doc(
      `<main><h1>Home</h1><div id="host"></div></main>` +
        `<script>document.getElementById("host").attachShadow({mode:"open"}).innerHTML = '<img src="data:,">'</script>`
    );
    const { problems } = await check(html);
    const selector = problems.find((p) => p.rule === "image-alt")!.selector!;
    expect(selector).toBe("#host img");
    expect(await page.locator(selector).count()).toBe(1);
  });

  it("works on a page whose policy forbids inline scripts", async () => {
    await page.route("https://strict.test/", (route) =>
      route.fulfill({
        contentType: "text/html",
        headers: { "Content-Security-Policy": "script-src 'none'" },
        body: doc(`<main><h1>Home</h1><img src="data:,"></main>`),
      })
    );
    await page.goto("https://strict.test/");
    expect((await findAccessibilityProblems(page)).problems.map((p) => p.rule)).toContain("image-alt");
  });
});
