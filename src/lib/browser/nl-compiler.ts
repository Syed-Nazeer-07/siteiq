import { checkDestructiveElementTarget, checkDestructiveInstruction } from "@/lib/security/action-guard";

export type CompiledStepAction =
  | { type: "goto"; target: string; description: string }
  | { type: "navigate_link"; keyword: string; description: string }
  | { type: "click"; target: string; description: string }
  | { type: "fill"; target: string; value: string; description: string }
  | { type: "check_email_validation"; description: string }
  | { type: "login_flow"; description: string }
  | { type: "assert_text"; expected: string; description: string }
  | { type: "audit_links"; description: string }
  | { type: "audit_responsive"; description: string }
  | { type: "audit_accessibility"; description: string }
  | { type: "screenshot"; label: string; description: string };

export interface CompilationResult {
  steps: CompiledStepAction[];
  blockedReason?: string;
}

export function compileNaturalLanguageTest(
  prompt: string,
  baseUrl: string
): CompilationResult {
  const safety = checkDestructiveInstruction(prompt);
  if (safety.blocked) {
    return { steps: [], blockedReason: safety.reason };
  }

  const clauses = prompt
    .split(/(?:,|;|\band\b|\bthen\b|\n|\.)+/i)
    .map((c) => c.trim())
    .filter((c) => c.length > 2);

  const steps: CompiledStepAction[] = [
    {
      type: "goto",
      target: baseUrl,
      description: `Open target website ${baseUrl}`,
    },
  ];

  for (const clause of clauses) {
    const lower = clause.toLowerCase();

    if (/^(open|visit|load)\s+(my\s+)?(website|site|homepage|home\s*page|url)/i.test(lower)) {
      continue;
    }

    // Invalid email / registration validation check
    if (
      (lower.includes("invalid email") || lower.includes("email validation") || lower.includes("validates")) &&
      (lower.includes("form") || lower.includes("registration") || lower.includes("signup") || lower.includes("sign up"))
    ) {
      steps.push({
        type: "check_email_validation",
        description: "Test registration/signup form validation against an invalid email address",
      });
      continue;
    }

    // Navigate to specific page e.g. "navigate to the pricing page" or "go to /pricing"
    const navMatch = clause.match(
      /(?:navigate|go|open|visit)\s+(?:to\s+)?(?:the\s+)?(["']?[\w\-/]+["']?)(?:\s+page)?/i
    );
    if (navMatch?.[1]) {
      const keyword = navMatch[1].replace(/^["']|["']$/g, "");
      if (keyword.toLowerCase() !== "website" && keyword.toLowerCase() !== "site") {
        steps.push({
          type: "navigate_link",
          keyword,
          description: `Navigate to "${keyword}" page`,
        });
        continue;
      }
    }

    // Verify/click button
    const btnMatch = clause.match(
      /(?:verify|check|click|press|tap)\s+(?:that\s+)?(?:the\s+)?(["']?[\w\s\-]+["']?)\s+(?:button|link|cta)(?:\s+works)?/i
    );
    if (btnMatch?.[1]) {
      const target = btnMatch[1].replace(/^["']|["']$/g, "").trim();
      const targetSafety = checkDestructiveElementTarget(target);
      if (targetSafety.blocked) {
        return { steps: [], blockedReason: targetSafety.reason };
      }
      steps.push({
        type: "click",
        target,
        description: `Click and verify "${target}" control`,
      });
      continue;
    }

    // Fill input: "fill email with test@example.com" / "enter foo into bar"
    const fillMatch = clause.match(
      /(?:fill|type|enter)\s+["']?([^"']+?)["']?\s+(?:with|into)\s+["']?([^"']+)["']?/i
    );
    if (fillMatch?.[1] && fillMatch[2]) {
      steps.push({
        type: "fill",
        target: fillMatch[1].trim(),
        value: fillMatch[2].trim(),
        description: `Fill "${fillMatch[1].trim()}"`,
      });
      continue;
    }

    // Login flow
    if (lower.includes("login") || lower.includes("sign in") || lower.includes("log in")) {
      steps.push({
        type: "login_flow",
        description: "Test authorized login flow using stored workspace test credentials",
      });
      continue;
    }

    // Audits
    if (lower.includes("broken link") || lower.includes("links")) {
      steps.push({
        type: "audit_links",
        description: "Verify links and buttons on current page",
      });
      continue;
    }

    if (lower.includes("responsive") || lower.includes("mobile") || lower.includes("tablet")) {
      steps.push({
        type: "audit_responsive",
        description: "Inspect desktop, tablet, and mobile responsive layout",
      });
      continue;
    }

    if (lower.includes("accessibility") || lower.includes("a11y") || lower.includes("wcag")) {
      steps.push({
        type: "audit_accessibility",
        description: "Run WCAG accessibility DOM checks",
      });
      continue;
    }

    // Assert visible text: "verify X is visible" / "check that X appears"
    const assertMatch = clause.match(
      /(?:verify|assert|confirm|check)\s+(?:that\s+)?["']([^"']+)["']/i
    );
    if (assertMatch?.[1]) {
      steps.push({
        type: "assert_text",
        expected: assertMatch[1],
        description: `Verify text "${assertMatch[1]}" is visible`,
      });
      continue;
    }

    if (lower.includes("screenshot") || lower.includes("capture")) {
      steps.push({
        type: "screenshot",
        label: "User requested screenshot",
        description: "Capture viewport screenshot",
      });
    }
  }

  // Always capture final screenshot if last step isn't already screenshot
  if (steps[steps.length - 1]?.type !== "screenshot") {
    steps.push({
      type: "screenshot",
      label: "Final verification state",
      description: "Capture final execution state screenshot",
    });
  }

  return { steps };
}
