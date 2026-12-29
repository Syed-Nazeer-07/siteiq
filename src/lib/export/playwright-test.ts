/**
 * Turns a run's findings into a Playwright test file: one test per problem, which fails
 * while the problem exists and passes once it is fixed. Imports nothing from the server,
 * so the results page can use it to decide whether there is anything to download.
 *
 * Every value here came from the tested website, so it only ever enters the file as a
 * JSON string literal, or as a comment with its line breaks removed.
 */
import type { FindingRecord } from "@/lib/db/types";

type Finding = Pick<FindingRecord, "category" | "title" | "page_url" | "evidence_json">;

const str = (value: string) => JSON.stringify(value);
const oneLine = (value: string) => value.replace(/[\r\n\u2028\u2029]+/g, " ").slice(0, 160);
const anyCase = (value: string, whole = false) => {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return `new RegExp(${str(whole ? `^\\s*${escaped}\\s*$` : escaped)}, "i")`;
};
const named = (name: string) =>
  `page.getByRole("button", { name: ${name} }).or(page.getByRole("link", { name: ${name} })).first()`;

/** The body of the test for one finding, or null when it cannot be replayed. */
function testBody(finding: Finding): string[] | null {
  const { category, title, page_url: url } = finding;
  const evidence = finding.evidence_json ?? {};
  const text = (key: string) => (typeof evidence[key] === "string" ? (evidence[key] as string) : null);
  const quoted = (pattern: RegExp) => title.match(pattern)?.[1] ?? null;
  const open = `await page.goto(${str(url)}, { waitUntil: "networkidle" });`;
  let value: string | null;

  if ((value = quoted(/^(?:Button|Link) does nothing: "(.*)"$/s))) {
    return [open, `await expectClickToDoSomething(page, ${named(anyCase(value, true))});`];
  }
  if ((value = quoted(/^(?:No link to|Missing UI control:) "(.*)"$/s))) {
    return [open, `await expect(${named(anyCase(value))}).toBeVisible();`];
  }
  if ((value = quoted(/^Missing field: "(.*)"$/s))) {
    const name = anyCase(value);
    return [open, `await expect(page.getByLabel(${name}).or(page.getByPlaceholder(${name})).first()).toBeVisible();`];
  }
  if ((value = quoted(/^Expected text missing: "(.*)"$/s))) {
    return [open, `await expect(page.locator("body")).toContainText(${str(value)}, { ignoreCase: true });`];
  }
  if (category === "broken_link" && (value = text("href"))) {
    return [`const response = await request.get(${str(value)});`, `expect(response.status()).toBeLessThan(400);`];
  }
  if (category === "broken_link" && title.startsWith("Failed to load page ")) {
    return [
      `const response = await page.goto(${str(title.slice("Failed to load page ".length))});`,
      `expect(response?.status()).toBeLessThan(400);`,
    ];
  }
  if (category === "broken_image" && (value = text("src"))) {
    return [
      open,
      `const image = page.locator(${str(`img[src=${str(value)}]`)}).first();`,
      `await image.scrollIntoViewIfNeeded();`,
      `await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);`,
    ];
  }
  if (category === "js_error" && (value = text("message") ?? text("consoleText"))) {
    const listen = text("message")
      ? `page.on("pageerror", (error) => errors.push(error.message));`
      : `page.on("console", (message) => message.type() === "error" && errors.push(message.text()));`;
    return [`const errors: string[] = [];`, listen, open, `expect(errors).not.toContain(${str(value)});`];
  }
  if (category === "network_error" && (value = text("url"))) {
    // A missing page may have been reached from elsewhere, so it is asked for itself.
    if (text("resourceType") === "document") {
      return [`const response = await request.get(${str(value)});`, `expect(response.status()).toBeLessThan(400);`];
    }
    return [
      `const failures: string[] = [];`,
      `page.on("requestfailed", (r) => r.url() === ${str(value)} && failures.push("request failed"));`,
      `page.on("response", (r) => r.url() === ${str(value)} && r.status() >= 400 && failures.push("HTTP " + r.status()));`,
      open,
      `expect(failures).toEqual([]);`,
    ];
  }
  const width = title.match(/^Horizontal overflow on .*\((\d+)px\)$/)?.[1];
  if (width) {
    return [
      `await page.setViewportSize({ width: ${width}, height: 900 });`,
      open,
      `const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);`,
      `expect(overflow).toBeLessThanOrEqual(1);`,
    ];
  }
  if (title === "Missing viewport meta tag") {
    return [open, `await expect(page.locator('meta[name="viewport"]')).toHaveCount(1);`];
  }
  return null;
}

/** A simpler version of the check SiteIQ runs, small enough to read in the exported file. */
const CLICK_HELPER = `
async function expectClickToDoSomething(page: Page, control: Locator) {
  await control.hover();
  await page.waitForTimeout(500);
  const state = () =>
    page.evaluate(() =>
      JSON.stringify([
        location.href,
        window.scrollX,
        window.scrollY,
        document.body.innerHTML,
        Array.from(document.querySelectorAll("input, select, textarea"), (el: any) => [el.value, el.checked]),
        { ...localStorage },
        { ...sessionStorage },
        document.cookie,
      ])
    );
  const before = await state();
  let acted = false;
  const note = () => (acted = true);
  page.on("request", note).on("popup", note).on("download", note).on("filechooser", note);
  page.on("dialog", (dialog) => {
    note();
    void dialog.dismiss();
  });
  await control.click();
  await expect.poll(async () => acted || (await state()) !== before, { message: "the click did nothing" }).toBe(true);
}
`;

export function buildPlaywrightTest(findings: Finding[]): { code: string; tests: number; leftOut: string[] } {
  const tests = new Map<string, string>();
  const leftOut = new Set<string>();
  for (const finding of findings) {
    const body = /^https?:\/\//i.test(finding.page_url) ? testBody(finding) : null;
    if (!body) {
      leftOut.add(oneLine(finding.title));
      continue;
    }
    // Test names must be unique within a file.
    const name = `${finding.title} on ${finding.page_url}`;
    const fixture = body.some((line) => line.includes("request.get(")) ? "{ request }" : "{ page }";
    tests.set(name, `test(${str(name)}, async (${fixture}) => {\n${body.map((line) => `  ${line}`).join("\n")}\n});\n`);
  }

  const bodies = [...tests.values()].join("\n");
  const clicks = bodies.includes("expectClickToDoSomething(");
  const header = [
    "// Exported from SiteIQ. Each test fails while its problem exists and passes once it is fixed.",
    "// Run with: npx playwright test",
    "// Each test opens the page directly. A problem that only appears after earlier steps or a",
    "// sign-in may not be reproduced, so treat a pass on an unfixed problem with suspicion.",
    ...[...leftOut].map((title) => `// Not exported, check by hand: ${title}`),
  ].join("\n");

  return {
    code:
      `${header}\nimport { expect, test${clicks ? ", type Locator, type Page" : ""} } from "@playwright/test";\n` +
      `${clicks ? CLICK_HELPER : ""}\n${bodies}`,
    tests: tests.size,
    leftOut: [...leftOut],
  };
}
