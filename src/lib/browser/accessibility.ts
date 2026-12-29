import axe, { type AxeResults, type ImpactValue, type RunOptions } from "axe-core";
import type { Page } from "playwright";
import type { FindingSeverity } from "@/lib/db/types";

/** WCAG A and AA, plus the two heading rules that help people navigate by headings. */
const OPTIONS: RunOptions = {
  runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
  rules: { "heading-order": { enabled: true }, "page-has-heading-one": { enabled: true } },
  resultTypes: ["violations", "incomplete"],
  iframes: false,
};

export interface AccessibilityProblem {
  rule: string;
  severity: FindingSeverity;
  detail: string;
  selector: string | null;
  helpUrl: string;
}

const severity = (impact: ImpactValue | undefined): FindingSeverity =>
  impact === "critical" ? "high" : impact === "serious" ? "medium" : "low";

/** Inside shadow roots axe gives a list per element; a CSS locator reads them as descendants. */
const selectorFor = (node: AxeResults["violations"][number]["nodes"][number]) => node.target.flat().join(" ");

/**
 * axe reports a logo such as "SiteI" plus a drawn "Q", labelled "SiteIQ home", as a label
 * that leaves out the visible text. When a picture finishes a word and the text on screen is
 * part of the label as written, it does not.
 */
async function withoutSplitWords(page: Page, violations: AxeResults["violations"]) {
  const kept: AxeResults["violations"] = [];
  for (const violation of violations) {
    if (violation.id !== "label-content-name-mismatch") {
      kept.push(violation);
      continue;
    }
    const nodes: typeof violation.nodes = [];
    for (const node of violation.nodes) {
      const covered = await page
        .locator(selectorFor(node))
        .first()
        .evaluate((el) => {
          const label = (el.getAttribute("aria-label") ?? "").replace(/\s+/g, "").toLowerCase();
          if (!el.querySelector("svg, img")) return false;
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          let onScreen = "";
          while (walker.nextNode()) {
            // Text kept only for screen readers is a pixel across at most.
            const box = walker.currentNode.parentElement!.getBoundingClientRect();
            if (box.width > 1 && box.height > 1) onScreen += walker.currentNode.nodeValue ?? "";
          }
          const text = onScreen.replace(/\s+/g, "").toLowerCase();
          return text.length > 0 && label.includes(text);
        })
        .catch(() => false);
      if (!covered) nodes.push(node);
    }
    if (nodes.length) kept.push({ ...violation, nodes });
  }
  return kept;
}

/**
 * Runs axe-core on the page. `unsure` counts the rules it could not decide, such as text
 * contrast over a picture. Frames inside the page are not checked.
 */
export async function findAccessibilityProblems(
  page: Page
): Promise<{ problems: AccessibilityProblem[]; unsure: number }> {
  // Evaluated as text rather than added as a <script>, which the site's security policy could block.
  await page.evaluate(axe.source);
  const results = await page.evaluate(
    (options) => (window as unknown as { axe: { run: (c: Document, o: RunOptions) => Promise<AxeResults> } }).axe.run(document, options),
    OPTIONS
  );
  return {
    unsure: results.incomplete.length,
    problems: (await withoutSplitWords(page, results.violations)).map((v) => {
      const count = v.nodes.length;
      const selector = v.nodes[0] ? selectorFor(v.nodes[0]) : null;
      return {
        rule: v.id,
        severity: severity(v.impact),
        detail: `${v.help}. ${count} ${count === 1 ? "element" : "elements"}, for example ${selector}.`,
        selector,
        helpUrl: v.helpUrl,
      };
    }),
  };
}
