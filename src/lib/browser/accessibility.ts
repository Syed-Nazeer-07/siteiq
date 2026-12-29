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

/**
 * axe reports a logo such as "SiteI" plus a drawn "Q", labelled "SiteIQ home", as a label
 * that leaves out the visible text. When every piece of text is part of the label, it does not.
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
        .locator(node.target.join(" "))
        .first()
        .evaluate((el) => {
          const label = (el.getAttribute("aria-label") ?? "").replace(/\s+/g, "").toLowerCase();
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          let pieces = 0;
          while (walker.nextNode()) {
            const text = (walker.currentNode.nodeValue ?? "").replace(/\s+/g, "").toLowerCase();
            if (!text) continue;
            if (!label.includes(text)) return false;
            pieces += 1;
          }
          return pieces > 0;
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
      const selector = v.nodes[0]?.target.join(" ") ?? null;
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
