/**
 * Turns a run's findings into a Playwright test file: one test per problem, which fails
 * while the problem exists and passes once it is fixed. Imports only plain name rules,
 * so the results page can use it to decide whether there is anything to download.
 *
 * Every value here came from the tested website, so it only ever enters the file as a
 * JSON string literal, or as a comment with its line breaks removed.
 */
import { EDITABLE, namePatterns } from "@/lib/browser/locate";
import type { FindingRecord } from "@/lib/db/types";

type Finding = Pick<FindingRecord, "category" | "title" | "page_url" | "evidence_json">;

const str = (value: string) => JSON.stringify(value);
const oneLine = (value: string) => value.replace(/[\r\n\u2028\u2029]+/g, " ").slice(0, 160);
const anyCase = (value: string, whole = false) => {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return `new RegExp(${str(whole ? `^\\s*${escaped}\\s*$` : escaped)}, "i")`;
};
/** The same whole-word match the scanner uses, so "sign" never finds "Design". */
const words = (value: string) => {
  const pattern = namePatterns(value)[1]!;
  return `new RegExp(${str(pattern.source)}, ${str(pattern.flags)})`;
};
const named = (name: string) =>
  `page.getByRole("button", { name: ${name} }).or(page.getByRole("link", { name: ${name} })).first()`;

interface TestBody {
  fixtures: "page" | "request" | "page, request";
  lines: string[];
}

/** The test for one finding, or null when it cannot be replayed. */
function testBody(finding: Finding): TestBody | null {
  const { category, title, page_url: url } = finding;
  const evidence = finding.evidence_json ?? {};
  const text = (key: string) => (typeof evidence[key] === "string" ? (evidence[key] as string) : null);
  const quoted = (pattern: RegExp) => title.match(pattern)?.[1] ?? null;
  const open = `await page.goto(${str(url)}, { waitUntil: "networkidle" });`;
  let value: string | null;
  const inPage = (lines: string[]): TestBody => ({ fixtures: "page", lines });
  const answers = (address: string): TestBody => ({
    fixtures: "request",
    lines: [`const response = await request.get(${str(address)});`, `expect(response.status()).toBeLessThan(400);`],
  });

  if ((value = quoted(/^(?:Button|Link) does nothing: "(.*)"$/s))) {
    return inPage([open, `await expectClickToDoSomething(page, ${named(anyCase(value, true))});`]);
  }
  if ((value = quoted(/^(?:No link to|Missing UI control:) "(.*)"$/s))) {
    const name = words(value);
    const control = `page.getByRole("button", { name: ${name} }).or(page.getByRole("link", { name: ${name} }))` +
      `.or(page.locator("a, button, summary").filter({ hasText: ${name} }))`;
    return inPage([open, `await expect(${control}.filter({ visible: true }).first()).toBeVisible();`]);
  }
  if ((value = quoted(/^Missing field: "(.*)"$/s))) {
    const name = words(value);
    const escaped = value.replace(/["\\]/g, "\\$&");
    const attributes = `input[name*="${escaped}" i], textarea[name*="${escaped}" i], input[type="${escaped}" i]`;
    return inPage([
      open,
      `const field = page.getByLabel(${name}).or(page.getByPlaceholder(${name})).or(page.locator(${str(attributes)}))`,
      `  .and(page.locator(${str(EDITABLE)})).filter({ visible: true });`,
      `await expect(field.first()).toBeVisible();`,
    ]);
  }
  if ((value = quoted(/^Expected text missing: "(.*)"$/s))) {
    return inPage([open, `await expect(page.locator("body")).toContainText(${str(value)}, { ignoreCase: true });`]);
  }
  if (category === "broken_link" && (value = text("href"))) {
    // Read from the page again, so correcting the link's address counts as fixing it.
    const was = `{ href: ${str(value)}, text: ${str(text("text") ?? "")} }`;
    return {
      fixtures: "page, request",
      lines: [
        open,
        `const links = await page.locator("a[href]").evaluateAll((anchors, was) => (anchors as HTMLAnchorElement[])`,
        `  .filter((a) => a.href === was.href || (was.text !== "" && (a.textContent ?? "").trim().slice(0, 80) === was.text))`,
        `  .map((a) => a.href), ${was});`,
        `expect(links.length, "the link is no longer on the page").toBeGreaterThan(0);`,
        `for (const link of links) {`,
        `  // One byte is enough to know the file is there.`,
        `  const response = await request.get(link, { headers: { range: "bytes=0-0" } });`,
        `  expect(response.status()).toBeLessThan(400);`,
        `}`,
      ],
    };
  }
  if (category === "broken_link" && title.startsWith("Failed to load page ")) {
    return inPage([
      `const response = await page.goto(${str(title.slice("Failed to load page ".length))});`,
      `expect(response?.status()).toBeLessThan(400);`,
    ]);
  }
  if (category === "broken_image" && (value = text("src"))) {
    // A fix usually changes the address, so the image is also known by its text and its place.
    const index = typeof evidence.index === "number" ? evidence.index : -1;
    const was = `{ src: ${str(value)}, alt: ${str(text("alt") ?? "")}, index: ${index} }`;
    return inPage([
      open,
      `await page.locator("img").evaluateAll((all) => all.forEach((img) => ((img as HTMLImageElement).loading = "eager")));`,
      `await expect.poll(() => page.locator("img").evaluateAll((all, was) => {`,
      `  const images = all as HTMLImageElement[];`,
      `  let found = images.filter((img) => img.getAttribute("src") === was.src);`,
      `  if (!found.length && was.alt) found = images.filter((img) => img.alt === was.alt);`,
      `  if (!found.length && images[was.index]) found = [images[was.index]!];`,
      `  return found.length > 0 && found.every((img) => img.complete && img.naturalWidth > 0);`,
      `}, ${was})).toBe(true);`,
    ]);
  }
  if (category === "js_error" && (value = text("message") ?? text("consoleText"))) {
    const listen = text("message")
      ? `page.on("pageerror", (error) => errors.push(error.message));`
      : `page.on("console", (message) => message.type() === "error" && errors.push(message.text()));`;
    return inPage([`const errors: string[] = [];`, listen, open, `expect(errors).not.toContain(${str(value)});`]);
  }
  if (category === "network_error" && (value = text("url"))) {
    // A missing page may have been reached from elsewhere, so it is asked for itself.
    if (text("resourceType") === "document") return answers(value);
    return inPage([
      `const failures: string[] = [];`,
      `page.on("requestfailed", (r) => r.url() === ${str(value)} && failures.push("request failed"));`,
      `page.on("response", (r) => r.url() === ${str(value)} && r.status() >= 400 && failures.push("HTTP " + r.status()));`,
      open,
      `expect(failures).toEqual([]);`,
    ]);
  }
  const width = title.match(/^Horizontal overflow on .*\((\d+)px\)$/)?.[1];
  if (width) {
    return inPage([
      `await page.setViewportSize({ width: ${width}, height: 900 });`,
      open,
      `const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);`,
      `expect(overflow).toBeLessThanOrEqual(1);`,
    ]);
  }
  if (title === "Missing viewport meta tag") {
    return inPage([open, `await expect(page.locator('meta[name="viewport"]')).toHaveCount(1);`]);
  }
  return null;
}

/** A simpler version of the check SiteIQ runs, small enough to read in the exported file. */
const CLICK_HELPER = `
async function expectClickToDoSomething(page: Page, control: Locator) {
  const background = new Set<string>();
  let clicked = false;
  let acted = false;
  const note = () => {
    if (clicked) acted = true;
  };
  page.on("request", (request) => {
    const address = request.url().split("?")[0]!;
    if (!clicked) background.add(address);
    else if (!background.has(address)) acted = true;
  });
  page.on("popup", note).on("download", note).on("filechooser", note).on("framenavigated", note).on("pageerror", note);
  page.on("dialog", (dialog) => {
    note();
    void dialog.dismiss();
  });
  await control.hover();
  // Learn what changes on its own, so a clock or a carousel is not credited to the click.
  await page.evaluate(() => {
    const watch = ((window as any).__watch = { armed: false, changed: false });
    const noisy = new Map<Node, Set<string>>();
    new MutationObserver((records) => {
      for (const record of records) {
        const kinds =
          record.type === "childList"
            ? [...record.addedNodes, ...record.removedNodes].map((n: any) => n.nodeName + "." + (n.className ?? ""))
            : [record.attributeName ?? record.type];
        const usual = noisy.get(record.target) ?? new Set<string>();
        noisy.set(record.target, usual);
        for (const kind of kinds) {
          if (!watch.armed) usual.add(kind);
          else if (!usual.has(kind)) watch.changed = true;
        }
      }
    }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  });
  await page.waitForTimeout(600);
  const state = () =>
    page.evaluate(() =>
      JSON.stringify([
        location.href,
        window.scrollX,
        window.scrollY,
        Array.from(document.querySelectorAll("input, select, textarea"), (el: any) => [el.value, el.checked]),
        { ...localStorage },
        { ...sessionStorage },
        document.cookie,
        document.querySelectorAll(":popover-open").length,
      ])
    );
  const before = await state();
  await page.evaluate(() => ((window as any).__watch.armed = true));
  clicked = true;
  await control.click();
  const changed = () => page.evaluate(() => (window as any).__watch?.changed ?? true);
  await expect
    .poll(async () => acted || (await changed()) || (await state()) !== before, { message: "the click did nothing" })
    .toBe(true);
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
    const lines = body.lines.map((line) => `  ${line}`).join("\n");
    tests.set(name, `test(${str(name)}, async ({ ${body.fixtures} }) => {\n${lines}\n});\n`);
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
