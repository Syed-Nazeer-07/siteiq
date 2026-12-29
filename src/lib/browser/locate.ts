import type { Locator, Page } from "playwright";

export type ControlRole = "button" | "link" | "menuitem" | "tab" | "switch" | "checkbox" | "radio";

const CLICKABLE: ControlRole[] = ["button", "link", "menuitem", "tab", "switch", "checkbox", "radio"];

/** Anything text can be typed into. */
export const EDITABLE =
  "input:not([type='checkbox'], [type='radio'], [type='submit'], [type='button'], [type='reset'], " +
  "[type='file'], [type='image'], [type='hidden']), textarea, [contenteditable]:not([contenteditable='false'])";

/**
 * The exact name, then the name as whole words. "signup", "sign up" and "sign-up" are
 * the same name; "sign" is not part of "Design".
 */
export function namePatterns(target: string): RegExp[] {
  const flexible = target
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/(sign|log)(up|in|out)/gi, "$1 $2")
    .replace(/[\s-]+/g, "[\\s-]*");
  return [
    new RegExp(`^\\s*${flexible}\\s*$`, "i"),
    new RegExp(`(?<![\\p{L}\\p{N}])${flexible}(?![\\p{L}\\p{N}])`, "iu"),
  ];
}

/** The first visible element of the first candidate that has one, so earlier candidates win. */
async function firstVisible(candidates: Locator[]): Promise<Locator | null> {
  for (const candidate of candidates) {
    const visible = candidate.filter({ visible: true }).first();
    if ((await visible.count()) > 0) return visible;
  }
  return null;
}

/** A button, link or similar control, found by the name a visitor or screen reader would use. */
export function findControl(page: Page, target: string, roles = CLICKABLE): Promise<Locator | null> {
  const [exact, words] = namePatterns(target) as [RegExp, RegExp];
  const byRole = (name: RegExp) => roles.map((role) => page.getByRole(role, { name }));
  return firstVisible([
    ...byRole(exact),
    ...byRole(words),
    // Clickable elements with no role, such as a link with no address.
    page.locator("a, button, summary").filter({ hasText: words }),
  ]);
}

/** A form field, by its label first, then its placeholder, name or type. */
export function findField(page: Page, target: string): Promise<Locator | null> {
  const editable = page.locator(EDITABLE);
  const quoted = target.replace(/["\\]/g, "\\$&");
  const named = namePatterns(target).flatMap((name) => [
    page.getByLabel(name).and(editable),
    ...(["textbox", "searchbox", "spinbutton", "combobox"] as const).map((role) =>
      page.getByRole(role, { name }).and(editable)
    ),
    page.getByPlaceholder(name),
  ]);
  return firstVisible([
    ...named,
    page.locator(`input[name*="${quoted}" i], textarea[name*="${quoted}" i], input[type="${quoted}" i]`),
  ]);
}

/** The email field of a form, whether or not it is typed as one. */
export function findEmailField(page: Page): Promise<Locator | null> {
  const editable = page.locator(EDITABLE);
  return firstVisible([
    page.locator("input[type='email']"),
    page.locator("input[name*='email' i]").and(editable),
    page.getByLabel(/e-?mail/i).and(editable),
    page.getByPlaceholder(/e-?mail/i),
  ]);
}
