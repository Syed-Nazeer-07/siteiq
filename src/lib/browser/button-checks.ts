import type { Page } from "playwright";
import type { RunMetrics } from "@/lib/db/types";
import { isSafeUnpromptedControl } from "@/lib/security/action-guard";
import { clickAndObserve } from "./click-effect";
import { controlNames } from "./control-names";
import { deadClickFinding, type AddFinding, type RecordStep } from "./run-helpers";

/** Shared by all pages of a run, so one button-heavy page cannot use up the whole time limit. */
export const MAX_BUTTON_CHECKS = 20;

/** Runs in the page, so it uses nothing from this module. */
function buttonState(el: Element) {
  return {
    // `form="id"` ties a button to a form it is not inside.
    form: Boolean(el.closest("form") || (el as HTMLButtonElement).form),
    inactive: el.matches(":disabled, [aria-disabled='true'], [aria-pressed='true'], [aria-selected='true'], [aria-current]"),
    markup: el.outerHTML,
  };
}

interface ButtonCheckContext {
  page: Page;
  metrics: RunMetrics;
  addFinding: AddFinding;
  recordStep: RecordStep;
  deadline: number;
  halted: () => Promise<boolean>;
}

/**
 * Presses each safely named button outside a form, on every scanned page, and reports the
 * ones that do nothing. Each page's step says what was not pressed and why.
 * Returns false when the user stopped the run.
 */
export async function checkButtons(ctx: ButtonCheckContext, urls: string[]): Promise<boolean> {
  const { page, metrics, addFinding, recordStep, deadline, halted } = ctx;
  /** Pressed on earlier pages, so a header repeated on every page is pressed once. */
  const done = new Set<string>();
  let total = 0;

  // Errors seen again only because a page was reloaded must not be counted twice.
  const open = async (url: string) => {
    const { jsErrors, failedRequests } = metrics;
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15000 });
    await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
    Object.assign(metrics, { jsErrors, failedRequests });
  };

  for (const url of urls) {
    if (await halted()) return false;
    const start = Date.now();
    let pressed = 0;
    let dead = 0;
    const left = { risky: 0, form: 0, inactive: 0, repeat: 0, limit: 0, time: 0, blocked: 0 };
    // Two buttons on one page can look alike and do different things, so these only count from the next page.
    const pressedHere: string[] = [];

    try {
      await open(url);
      const controls = page.locator("button:visible, [role='button']:visible");
      const found: Array<ReturnType<typeof buttonState>> = [];
      for (const control of await controls.all()) found.push(await control.evaluate(buttonState));

      let fresh = true;
      for (const [index, button] of found.entries()) {
        if (await halted()) return false;
        if (button.form) left.form += 1;
        else if (button.inactive) left.inactive += 1;
        else if (done.has(button.markup)) left.repeat += 1;
        else {
          try {
            // Start each press from a fresh page, so an earlier one cannot change the result.
            if (!fresh) {
              await open(url);
              fresh = true;
            }
            // The reloaded page may not match the one first read, so look again before pressing.
            const now = await controls.nth(index).evaluate(buttonState);
            const names = await controls.nth(index).evaluate(controlNames);
            if (now.form) left.form += 1;
            else if (now.inactive) left.inactive += 1;
            else if (!isSafeUnpromptedControl(names)) left.risky += 1;
            else if (total >= MAX_BUTTON_CHECKS) left.limit += 1;
            else if (Date.now() > deadline) left.time += 1;
            else {
              const label = names[0]!.slice(0, 80);
              fresh = false;
              const effect = await clickAndObserve(page, controls.nth(index));
              pressedHere.push(now.markup);
              total += 1;
              pressed += 1;
              if (effect) continue;
              dead += 1;
              const shotId = await recordStep({
                action: "click",
                target: label,
                status: "failed",
                detail: `Nothing happened after clicking "${label}"`,
                page,
                isFailure: true,
                durationMs: 0,
              });
              addFinding(deadClickFinding(label, url, shotId));
            }
          } catch {
            // Covered or removed before it could be pressed: not evidence that it is dead.
            left.blocked += 1;
          }
        }
      }
    } catch {
      await recordStep({
        action: "audit_buttons",
        target: url,
        status: "skipped",
        detail: "The page did not load again, so its buttons were not checked.",
        durationMs: Date.now() - start,
      });
      continue;
    }

    for (const markup of pressedHere) done.add(markup);

    const reasons = [
      [left.risky, "with a risky or missing name"],
      [left.form, "inside a form"],
      [left.inactive, "disabled or already selected"],
      [left.repeat, "already pressed on an earlier page"],
      [left.limit, `over the limit of ${MAX_BUTTON_CHECKS} per run`],
      [left.time, "after the time limit was reached"],
      [left.blocked, "covered or removed before they could be pressed"],
    ]
      .filter(([count]) => count)
      .map(([count, why]) => `${count} ${why}`);
    const untested = left.limit + left.time + left.blocked;

    await recordStep({
      action: "audit_buttons",
      target: url,
      status: dead > 0 ? "failed" : untested > 0 ? "skipped" : "passed",
      detail:
        `Pressed ${pressed} ${pressed === 1 ? "button" : "buttons"}. ${dead} did nothing.` +
        (reasons.length ? ` Not pressed: ${reasons.join(", ")}.` : ""),
      durationMs: Date.now() - start,
    });
  }
  return true;
}
