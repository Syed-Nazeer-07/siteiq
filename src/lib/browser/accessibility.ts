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
    problems: results.violations.map((v) => {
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
