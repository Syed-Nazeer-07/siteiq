export interface DestructiveActionCheck {
  blocked: boolean;
  reason?: string;
}

const DESTRUCTIVE_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern:
      /\b(complete|confirm|place|submit)\s+(order|purchase|payment|checkout)\b|\b(buy\s+now|pay\s+now|checkout\s+now|charge\s+card)\b/i,
    reason: "Automated financial purchases and checkout submissions are blocked.",
  },
  {
    pattern:
      /\b(delete|remove|terminate|close|purge|destroy)\s+(account|workspace|organization|user|project|database|data)\b/i,
    reason: "Destructive deletion actions are blocked during automated testing.",
  },
  {
    pattern:
      /\b(wire\s+transfer|send\s+money|send\s+payment|transfer\s+funds|unsubscribe\s+all)\b/i,
    reason: "Financial transfers and irreversible account mutations are blocked.",
  },
  {
    pattern: /\b(send\s+email|send\s+message|broadcast\s+message|post\s+publicly|publish\s+post)\b/i,
    reason: "Outbound messaging and public posting actions are blocked unless scoped to test validation.",
  },
];

const DESTRUCTIVE_SELECTOR_PATTERNS: RegExp[] = [
  /delete[-_ ]?account/i,
  /confirm[-_ ]?purchase/i,
  /place[-_ ]?order/i,
  /pay[-_ ]?now/i,
  /destroy[-_ ]?workspace/i,
];

export function checkDestructiveInstruction(text: string): DestructiveActionCheck {
  const normalized = text.trim();
  for (const rule of DESTRUCTIVE_PATTERNS) {
    if (rule.pattern.test(normalized)) {
      return { blocked: true, reason: rule.reason };
    }
  }
  return { blocked: false };
}

export function checkDestructiveElementTarget(labelOrSelector: string): DestructiveActionCheck {
  const normalized = labelOrSelector.trim();
  for (const rule of DESTRUCTIVE_PATTERNS) {
    if (rule.pattern.test(normalized)) {
      return { blocked: true, reason: rule.reason };
    }
  }
  for (const pat of DESTRUCTIVE_SELECTOR_PATTERNS) {
    if (pat.test(normalized)) {
      return {
        blocked: true,
        reason: `Target "${normalized.slice(0, 80)}" matches a protected destructive action selector.`,
      };
    }
  }
  return { blocked: false };
}

/** Blocks a control when any of the names it goes by is destructive. */
export function checkDestructiveControl(names: string[]): DestructiveActionCheck & { name?: string } {
  for (const name of names) {
    const check = checkDestructiveElementTarget(name);
    if (check.blocked) return { ...check, name };
  }
  return { blocked: false };
}

/**
 * Words that stop the automatic scan from pressing a control. Far stricter than the
 * patterns above: nobody asked for these clicks, so skipping a harmless button is
 * cheaper than pressing a harmful one.
 */
const UNPROMPTED_CLICK_RISK =
  /\b(delete|remove|destroy|erase|clear|reset|log ?out|sign ?out|pay|buy|purchase|order|checkout|subscribe|unsubscribe|send|submit|publish|post|share|invite|confirm|approve|reject|cancel|deactivate|disable|archive|revoke|disconnect|unlink|upgrade|downgrade|download|install|save)\b/i;

export function isSafeUnpromptedClick(label: string): boolean {
  const name = label.trim();
  // A control with no name could do anything.
  return name.length > 0 && !UNPROMPTED_CLICK_RISK.test(name) && !checkDestructiveElementTarget(name).blocked;
}

/** The automatic scan needs a control to have a name, and every name it has to be harmless. */
export function isSafeUnpromptedControl(names: string[]): boolean {
  return names.length > 0 && names.every(isSafeUnpromptedClick);
}
