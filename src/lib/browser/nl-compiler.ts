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
  /** Parts of the request that match no action. They are reported, never silently dropped. */
  notUnderstood: string[];
  blockedReason?: string;
}

const VERBS =
  "open|visit|load|go|navigate|click|press|tap|fill|type|enter|check|verify|assert|confirm|make|ensure|expect|" +
  "test|run|audit|log|sign|take|capture|add|submit|select|search|scroll|see|wait|inspect|put|look|find|scan";

/** Commas, sentence ends, and "and"/"then" only where another action follows. */
const SEPARATOR = new RegExp(
  `[;,\\n]+|[.!?]+(?=\\s|$)|\\s+(?:and\\s+then|and|then)\\s+(?=(?:(?:then|also)\\s+)?(?:${VERBS})\\b)`,
  "i"
);

const QUOTED = /(^|[\s(])("[^"\n]*"|“[^”\n]*”|'[^'\n]*'(?=$|[\s).,;!?]))/g;

const FILLER = /^(?:(?:and|then|also|first|next|finally|lastly|please|after that)\b[\s,]*)+/i;

const OPEN_HOME = /^(?:open|visit|load|go to)\s+(?:(?:my|the|this|our)\s+)?(?:website|site|home\s?page|home|url|page)$/i;
const IT_WORKS = /^(?:verify|check|confirm|make sure|ensure)\s+(?:that\s+)?it\s+(?:works|does something)$/i;
const ASSERT_TEXT =
  /^(?:verify|assert|confirm|check|make sure|ensure|expect|see)\s+(?:that\s+)?(?:(?:the\s+)?(?:page\s+(?:shows|contains|says|has)|text|heading)\s+)?(\0\d+\0)(?:\s+(?:is\s+)?(?:visible|shown|displayed|present|on the page)|\s+appears)?$/i;
const MENTIONS_EMAIL_CHECK = /\b(?:invalid|bad|wrong)\s+e-?mail\b|\be-?mail\s+validation\b|\bvalidates?\b.*\be-?mails?\b/i;
const EMAIL_CHECK_OPENING = /^(?:check|verify|test|confirm|make sure|ensure|the|whether|submit|enter|type|try)\b/i;
const FILL_WITH = /^(?:fill(?:\s+(?:in|out))?|enter|type)\s+(?:the\s+)?(.+?)\s+with\s+(.+)$/i;
const TYPE_INTO = /^(?:type|enter|put|fill in)\s+(.+?)\s+(?:into|in)\s+(?:the\s+)?(.+)$/i;
const CLICK = /^(?:click|press|tap)(?:\s+on)?\s+(?:the\s+)?(.+?)(?:\s+(?:button|link|cta))?(?:\s+works)?$/i;
const CONTROL_WORKS =
  /^(?:verify|check|test|confirm|make sure|ensure)\s+(?:that\s+)?(?:the\s+)?(.+?)\s+(?:button|link|cta)(?:\s+(?:works|is working|does something))?$/i;
const NAVIGATE =
  /^(?:navigate|go|open|visit|load)\s+(?:to\s+)?(?:the\s+)?(\S+|[\w\- ]+?(?=\s+page$))(?:\s+page)?$/i;
const LOG_IN =
  /^(?:(?:check|verify|test)\s+(?:that\s+)?(?:the\s+)?)?(?:log\s?in|sign\s?in)(?:\s+(?:flow|form|works|with\s+(?:(?:the|my)\s+)?(?:(?:saved|test)\s+)?(?:account|credentials|sign-?in)))*$/i;
const LINKS =
  /^(?:(?:check|verify|test|audit|find|look|scan|run)\s+)?(?:for\s+)?(?:(?:all|the|a)\s+)*(?:broken\s+)?(?:links?|images?)(?:\s+and\s+(?:broken\s+)?(?:links?|images?))?(?:\s+(?:audit|check|work|are working))?$/i;
const RESPONSIVE =
  /^(?:(?:check|verify|test|audit|run|inspect)\s+)?(?:(?:the|a|for)\s+)*(?:responsive(?:ness)?|mobile|tablet|phone)(?:\s+and\s+(?:mobile|tablet|phone))?(?:\s+(?:layouts?|design|views?|audit|check))*(?:\s+on\s+(?:mobile|tablet|phones?)(?:\s+and\s+(?:mobile|tablet|phones?))?)?$/i;
const ACCESSIBILITY =
  /^(?:(?:check|verify|test|audit|run)\s+)?(?:(?:the|an?|for)\s+)*(?:accessibility|a11y|wcag)(?:\s+(?:audit|check|checks|issues))*$/i;
const SCREENSHOT = /^(?:(?:take|capture)\s+)?(?:a\s+)?screenshot$|^capture(?:\s+(?:the\s+)?(?:page|screen|result))?$/i;

/** Cuts a request into clauses. Quoted text is set aside first, so it is never cut or read as a command. */
function splitClauses(prompt: string) {
  const quotes: string[] = [];
  const masked = prompt.replace(QUOTED, (_match, before: string, quoted: string) => {
    quotes.push(quoted);
    return `${before}\0${quotes.length - 1}\0`;
  });
  const restore = (text: string) => text.replace(/\0(\d+)\0/g, (_m, i: string) => quotes[Number(i)]!);
  const clauses = masked
    .split(SEPARATOR)
    .map((c) => c.trim().replace(FILLER, ""))
    .filter(Boolean);
  return { clauses, restore };
}

export function compileNaturalLanguageTest(prompt: string, baseUrl: string): CompilationResult {
  const safety = checkDestructiveInstruction(prompt);
  if (safety.blocked) {
    return { steps: [], notUnderstood: [], blockedReason: safety.reason };
  }

  const { clauses, restore } = splitClauses(prompt);
  const unquote = (text: string) => restore(text.trim()).replace(/^["'“]|["'”]$/g, "").trim();
  const steps: CompiledStepAction[] = [
    { type: "goto", target: baseUrl, description: `Open target website ${baseUrl}` },
  ];
  const notUnderstood: string[] = [];

  for (const clause of clauses) {
    let match: RegExpMatchArray | null;

    if (OPEN_HOME.test(clause)) continue;
    // The click before it is already judged by whether anything happened.
    if (IT_WORKS.test(clause) && steps.at(-1)?.type === "click") continue;

    if ((match = clause.match(ASSERT_TEXT))) {
      const expected = unquote(match[1]!);
      steps.push({ type: "assert_text", expected, description: `Verify text "${expected}" is visible` });
    } else if (MENTIONS_EMAIL_CHECK.test(clause) && EMAIL_CHECK_OPENING.test(clause)) {
      steps.push({
        type: "check_email_validation",
        description: "Test form validation against an invalid email address",
      });
    } else if ((match = clause.match(FILL_WITH)) || (match = clause.match(TYPE_INTO))) {
      const into = !FILL_WITH.test(clause);
      const target = unquote(match[into ? 2 : 1]!).replace(/\s+(?:field|box|input)$/i, "");
      const value = unquote(match[into ? 1 : 2]!);
      steps.push({ type: "fill", target, value, description: `Fill "${target}"` });
    } else if (LINKS.test(clause)) {
      steps.push({ type: "audit_links", description: "Verify links and images on the current page" });
    } else if (RESPONSIVE.test(clause)) {
      steps.push({ type: "audit_responsive", description: "Inspect desktop, tablet, and mobile layout" });
    } else if (ACCESSIBILITY.test(clause)) {
      steps.push({ type: "audit_accessibility", description: "Run accessibility checks" });
    } else if (SCREENSHOT.test(clause)) {
      steps.push({ type: "screenshot", label: "User requested screenshot", description: "Capture a screenshot" });
    } else if (LOG_IN.test(clause)) {
      steps.push({ type: "login_flow", description: "Test sign-in with the saved test account" });
    } else if ((match = clause.match(CLICK) ?? clause.match(CONTROL_WORKS))) {
      const target = unquote(match[1]!);
      const targetSafety = checkDestructiveElementTarget(target);
      if (targetSafety.blocked) {
        return { steps: [], notUnderstood: [], blockedReason: targetSafety.reason };
      }
      steps.push({ type: "click", target, description: `Click and verify "${target}" control` });
    } else if ((match = clause.match(NAVIGATE))) {
      const where = unquote(match[1]!);
      if (!/^(?:\/|https?:)/i.test(where)) {
        steps.push({ type: "navigate_link", keyword: where, description: `Navigate to "${where}" page` });
        continue;
      }
      // An address is opened as written, but never on another site.
      const url = URL.canParse(where, baseUrl) ? new URL(where, baseUrl) : null;
      if (url && url.origin === new URL(baseUrl).origin) {
        steps.push({ type: "goto", target: url.toString(), description: `Open ${url.pathname}` });
      } else {
        notUnderstood.push(restore(clause));
      }
    } else {
      notUnderstood.push(restore(clause));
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

  return { steps, notUnderstood };
}
