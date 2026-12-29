import type { BrowserContext, Locator, Page, Response } from "playwright";
import { getDb, type RunMetrics, type TestRunRecord } from "@/lib/db";
import { checkDestructiveElementTarget } from "@/lib/security/action-guard";
import { detectCaptchaOrBotChallenge } from "./captcha-detector";
import { clickAndObserve } from "./click-effect";
import type { CompiledStepAction } from "./nl-compiler";
import {
  aimAt,
  brokenImageFinding,
  brokenLinkFinding,
  checkControlSignals,
  checkLink,
  deadClickFinding,
  findBrokenImages,
  scrollThrough,
  signIn,
  type AddFinding,
  type CaptureFrame,
  type RecordStep,
  type TestCredentials,
} from "./run-helpers";

export interface ScriptedRunContext {
  run: TestRunRecord;
  website: { is_authorized: boolean; ownership_confirmed: boolean };
  page: Page;
  context: BrowserContext;
  steps: CompiledStepAction[];
  decryptedCreds: TestCredentials | null;
  metrics: RunMetrics;
  addFinding: AddFinding;
  recordStep: RecordStep;
  captureFrame: CaptureFrame;
  audits: { accessibility: () => Promise<void>; responsive: () => Promise<void> };
  startTime: number;
  maxTimeoutMs: number;
  abortSignal?: AbortSignal;
}

const EMAIL_REJECTION =
  /(?:invalid|valid|correct)\s+e-?mail|e-?mail[^.\n]{0,40}(?:invalid|not valid|incorrect)|enter (?:a|an) valid/gi;

function buildFlexibleTargetRegex(target: string): RegExp {
  const escaped = target.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Allow optional whitespace/hyphen between common compound words like "signup" <-> "sign up"
  const flex = escaped
    .replace(/signup/gi, "sign[\\s-]*up")
    .replace(/signin/gi, "sign[\\s-]*in")
    .replace(/login/gi, "log[\\s-]*in")
    .replace(/\\s\+/g, "[\\s-]+");
  return new RegExp(flex, "i");
}

/** A form field by its label, placeholder, name or type, in that order of preference. */
function findField(page: Page, target: string): Locator {
  const quoted = target.replace(/["\\]/g, "\\$&");
  const editable = page.locator("input, textarea, [contenteditable='true']");
  return page
    .getByLabel(target)
    .and(editable)
    .or(page.getByPlaceholder(target))
    .or(
      page.locator(
        `input[name*="${quoted}" i], textarea[name*="${quoted}" i], input[type="${quoted}" i]`
      )
    )
    .first();
}

/** Clicks and waits out any page load it starts, noting the status the new page answered with. */
async function follow(page: Page, locator: Locator) {
  const navigation: Promise<Response | null> = page
    .waitForNavigation({ waitUntil: "domcontentloaded", timeout: 15_000 })
    .catch(() => null);
  const effect = await clickAndObserve(page, locator);
  const response = effect ? await navigation : null;
  return { effect, status: response?.status() ?? 0 };
}

export async function executeScriptedSteps(ctx: ScriptedRunContext): Promise<"ok" | "stopped" | "captcha"> {
  const db = getDb();
  const { run, page, context, metrics, addFinding, recordStep, captureFrame } = ctx;

  for (const [index, step] of ctx.steps.entries()) {
    if (Date.now() - ctx.startTime > ctx.maxTimeoutMs) {
      for (const left of ctx.steps.slice(index)) {
        await recordStep({
          action: left.type,
          target: left.description,
          status: "skipped",
          detail: "Not run: the time limit was reached.",
          durationMs: 0,
        });
      }
      break;
    }
    if ((await checkControlSignals(run.id, ctx.abortSignal)) === "stop") {
      await db.updateTestRun(run.id, {
        status: "stopped",
        current_action: "Stopped by user",
        completed_at: new Date().toISOString(),
      });
      return "stopped";
    }

    await db.updateTestRun(run.id, { current_action: step.description });
    const stepStart = Date.now();
    const took = () => Date.now() - stepStart;

    try {
      if (step.type === "goto") {
        const response = await page.goto(step.target, { waitUntil: "domcontentloaded", timeout: 20000 });
        await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
        metrics.pagesCrawled = (metrics.pagesCrawled ?? 0) + 1;

        const captcha = await detectCaptchaOrBotChallenge(page);
        if (captcha.detected) {
          await recordStep({
            action: "captcha_check",
            target: step.target,
            status: "failed",
            detail: captcha.evidence ?? "CAPTCHA detected",
            page,
            isFailure: true,
            durationMs: took(),
          });
          await db.updateTestRun(run.id, {
            status: "blocked_by_captcha",
            current_action: `Halted on ${captcha.provider ?? "CAPTCHA"}`,
            completed_at: new Date().toISOString(),
          });
          return "captcha";
        }

        const status = response?.status() ?? 0;
        await recordStep({
          action: "goto",
          target: step.target,
          status: status >= 400 ? "failed" : "passed",
          detail: status >= 400 ? `The page answered with HTTP ${status}` : `Loaded ${page.url()}`,
          page,
          isFailure: status >= 400,
          durationMs: took(),
        });
      } else if (step.type === "navigate_link") {
        const keyword = step.keyword.replace(/^\//, "").toLowerCase();
        const link = page
          .locator("a, button")
          .filter({ hasText: buildFlexibleTargetRegex(keyword) })
          .first();
        if ((await link.count()) > 0) {
          const aim = await aimAt(page, link);
          const frame = await captureFrame(page, `Before clicking "${step.keyword}"`);
          const { effect, status } = await follow(page, link);
          const ok = Boolean(effect) && status < 400;
          metrics.pagesCrawled = (metrics.pagesCrawled ?? 0) + 1;
          await recordStep({
            action: "navigate_link",
            target: step.keyword,
            status: ok ? "passed" : "failed",
            detail: !effect
              ? `Nothing happened after clicking "${step.keyword}"`
              : status >= 400
                ? `The link led to a page that answered with HTTP ${status}`
                : `Navigated to ${page.url()}`,
            frame,
            aim,
            durationMs: took(),
          });
          const shotId = await recordStep({
            action: "result",
            target: step.keyword,
            status: ok ? "passed" : "failed",
            detail: `Page after the click: ${page.url()}`,
            page,
            isFailure: !ok,
            durationMs: 0,
          });
          if (!effect) addFinding(deadClickFinding(step.keyword, page.url(), shotId, "Link"));
        } else {
          const from = page.url();
          const direct = new URL(`/${keyword}`, new URL(from).origin).toString();
          // Asked quietly first, so a guessed address never shows up as a finding.
          const probe = await checkLink(context, direct);
          const exists = Boolean(probe && "status" in probe && probe.status < 400);
          const shotId = await recordStep({
            action: "navigate_link",
            target: step.keyword,
            status: "failed",
            detail:
              `No link or button named "${step.keyword}" on ${from}.` +
              (exists ? ` Opened ${direct} directly so the remaining steps could run.` : ""),
            page,
            isFailure: true,
            durationMs: took(),
          });
          addFinding({
            category: "navigation",
            severity: "high",
            title: `No link to "${step.keyword}"`,
            description: `Visitors on ${from} have no link or button named "${step.keyword}" to follow.`,
            pageUrl: from,
            screenshotId: shotId,
          });
          if (exists) await page.goto(direct, { waitUntil: "domcontentloaded", timeout: 10000 });
        }
      } else if (step.type === "click") {
        const safety = checkDestructiveElementTarget(step.target);
        if (safety.blocked) {
          await recordStep({
            action: "safety_guard",
            target: step.target,
            status: "skipped",
            detail: safety.reason ?? "Blocked destructive click",
            durationMs: took(),
          });
          continue;
        }
        const locator = page
          .locator("button, a, [role='button'], input[type='submit']")
          .filter({ hasText: buildFlexibleTargetRegex(step.target) })
          .first();
        if ((await locator.count()) === 0) {
          const shotId = await recordStep({
            action: "click",
            target: step.target,
            status: "failed",
            detail: `Control "${step.target}" not found on ${page.url()}`,
            page,
            isFailure: true,
            durationMs: took(),
          });
          addFinding({
            category: "broken_button",
            severity: "high",
            title: `Missing UI control: "${step.target}"`,
            description: `Could not locate button or link matching "${step.target}" on ${page.url()}.`,
            pageUrl: page.url(),
            screenshotId: shotId,
          });
          continue;
        }

        const aim = await aimAt(page, locator);
        const frame = await captureFrame(page, `Before clicking "${step.target}"`);
        const previous = page.url();
        const effect = await clickAndObserve(page, locator);
        await recordStep({
          action: "click",
          target: step.target,
          status: "passed",
          detail:
            page.url() !== previous
              ? `Clicked "${step.target}", navigated to ${page.url()}`
              : `Clicked "${step.target}" on ${page.url()}`,
          frame,
          aim,
          durationMs: took(),
        });
        const shotId = await recordStep({
          action: "result",
          target: step.target,
          status: effect ? "passed" : "failed",
          detail: effect
            ? `The click ${effect}. Page after the click: ${page.url()}`
            : `Nothing happened after clicking "${step.target}"`,
          page,
          isFailure: !effect,
          durationMs: 0,
        });
        if (!effect) addFinding(deadClickFinding(step.target, page.url(), shotId));
      } else if (step.type === "fill") {
        const field = findField(page, step.target);
        if ((await field.count()) > 0) {
          const aim = await aimAt(page, field);
          await field.fill(step.value);
          await recordStep({
            action: "fill",
            target: step.target,
            status: "passed",
            detail: `Entered value into "${step.target}"`,
            page,
            aim,
            durationMs: took(),
          });
        } else {
          const shotId = await recordStep({
            action: "fill",
            target: step.target,
            status: "failed",
            detail: `Input "${step.target}" not found`,
            page,
            isFailure: true,
            durationMs: took(),
          });
          addFinding({
            category: "missing_field",
            severity: "high",
            title: `Missing field: "${step.target}"`,
            description: `No field labelled or named "${step.target}" on ${page.url()}.`,
            pageUrl: page.url(),
            screenshotId: shotId,
          });
        }
      } else if (step.type === "check_email_validation") {
        await checkEmailValidation(ctx, took);
      } else if (step.type === "login_flow") {
        const allowed = ctx.website.is_authorized && ctx.website.ownership_confirmed && ctx.decryptedCreds;
        const found = allowed && (await signIn(page, ctx.decryptedCreds!, recordStep, captureFrame));
        if (!found) {
          await recordStep({
            action: "login_flow",
            target: "Login form",
            status: "skipped",
            detail: allowed
              ? `No sign-in form on ${page.url()}, so sign-in was not tested.`
              : "Login test skipped: requires authorized website with stored workspace test credentials.",
            page,
            durationMs: took(),
          });
        }
      } else if (step.type === "assert_text") {
        const text = await page.locator("body").innerText();
        const found = text.toLowerCase().includes(step.expected.toLowerCase());
        const shotId = await recordStep({
          action: "assert_text",
          target: step.expected,
          status: found ? "passed" : "failed",
          detail: found ? `Text "${step.expected}" verified on page` : `Text "${step.expected}" not found`,
          page,
          isFailure: !found,
          durationMs: took(),
        });
        if (!found) {
          addFinding({
            category: "assertion_failed",
            severity: "high",
            title: `Expected text missing: "${step.expected}"`,
            description: `Assertion failed on ${page.url()}.`,
            pageUrl: page.url(),
            screenshotId: shotId,
          });
        }
      } else if (step.type === "audit_links") {
        await auditLinks(ctx, took);
      } else if (step.type === "audit_accessibility") {
        await ctx.audits.accessibility();
      } else if (step.type === "audit_responsive") {
        await ctx.audits.responsive();
        await page.setViewportSize({ width: 1440, height: 900 });
      } else if (step.type === "screenshot") {
        await recordStep({
          action: "screenshot",
          target: page.url(),
          status: "passed",
          detail: step.description,
          page,
          screenshotLabel: step.label,
          durationMs: took(),
        });
      }
    } catch (err) {
      if (ctx.abortSignal?.aborted) {
        throw err;
      }
      const shotId = await recordStep({
        action: step.type,
        target: step.description,
        status: "failed",
        detail: err instanceof Error ? err.message : "Step execution error",
        page,
        isFailure: true,
        durationMs: took(),
      });
      addFinding({
        category: "step_failure",
        severity: "high",
        title: `Step failed: ${step.description}`,
        description: err instanceof Error ? err.message : "Unexpected browser step error",
        pageUrl: page.url(),
        screenshotId: shotId,
      });
    }
  }

  return "ok";
}

/**
 * Submits a bad address and requires the form itself to object: the browser blocking
 * it, the field being marked invalid, or a new message about the address.
 */
async function checkEmailValidation(ctx: ScriptedRunContext, took: () => number): Promise<void> {
  const { page, addFinding, recordStep, captureFrame } = ctx;
  if (!ctx.website.is_authorized || !ctx.website.ownership_confirmed) {
    await recordStep({
      action: "check_email_validation",
      target: "Registration email input",
      status: "skipped",
      detail: "Form submission testing requires website ownership confirmation & authorization.",
      durationMs: took(),
    });
    return;
  }

  const email = page.locator("input[type='email'], input[name*='email' i]").first();
  if ((await email.count()) === 0) {
    const shotId = await recordStep({
      action: "check_email_validation",
      target: "Registration form",
      status: "failed",
      detail: `No email field found on ${page.url()}`,
      page,
      isFailure: true,
      durationMs: took(),
    });
    addFinding({
      category: "form_validation",
      severity: "high",
      title: "Registration form email input not found",
      description: `Expected an email input field on ${page.url()} to test invalid email validation.`,
      pageUrl: page.url(),
      screenshotId: shotId,
    });
    return;
  }

  const aim = await aimAt(page, email);
  await email.fill("not-an-email");
  const frame = await captureFrame(page, "Invalid email typed");
  const submit = email
    .locator("xpath=ancestor::form[1]")
    .locator("button[type='submit'], button:not([type]), input[type='submit']")
    .first();
  if ((await submit.count()) === 0) {
    await recordStep({
      action: "check_email_validation",
      target: "Registration email validation",
      status: "skipped",
      detail: "No submit button in the email field's form, so nothing was submitted.",
      frame,
      aim,
      durationMs: took(),
    });
    return;
  }

  const browserBlocks = await email.evaluate((el) => {
    const input = el as HTMLInputElement;
    return !input.checkValidity() && Boolean(input.form) && !input.form!.noValidate;
  });
  const skipsValidation = await submit.evaluate((el) => el.hasAttribute("formnovalidate"));
  const complaints = async () => (await page.locator("body").innerText()).match(EMAIL_REJECTION)?.length ?? 0;
  const before = { url: page.url(), complaints: await complaints() };
  await submit.click();

  let rejected = false;
  const deadline = Date.now() + 3000;
  do {
    await page.waitForTimeout(250);
    const marked =
      (await email.count()) > 0 && (await email.getAttribute("aria-invalid")) === "true";
    rejected = marked || (await complaints()) > before.complaints;
  } while (!rejected && Date.now() < deadline);
  const passed = rejected || (browserBlocks && !skipsValidation && page.url() === before.url);

  await recordStep({
    action: "check_email_validation",
    target: "Registration email validation",
    status: passed ? "passed" : "failed",
    detail: passed
      ? "The form refused the invalid address 'not-an-email'."
      : "Submitted 'not-an-email' and the form did not object.",
    frame,
    aim,
    durationMs: took(),
  });
  const shotId = await recordStep({
    action: "result",
    target: "Registration email validation",
    status: passed ? "passed" : "failed",
    detail: `Page after submitting: ${page.url()}`,
    page,
    isFailure: !passed,
    durationMs: 0,
  });
  if (!passed) {
    addFinding({
      category: "form_validation",
      severity: "medium",
      title: "Form accepted an invalid email address",
      description: `Submitting 'not-an-email' on ${before.url} produced no refusal or message.`,
      pageUrl: before.url,
      screenshotId: shotId,
    });
  }
}

/** Opens up to 12 of the current page's links and looks for images that failed. */
async function auditLinks(ctx: ScriptedRunContext, took: () => number): Promise<void> {
  const { page, context, metrics, addFinding, recordStep } = ctx;
  await scrollThrough(page);
  const images = await findBrokenImages(page);
  const links = await page.evaluate(() =>
    Array.from(document.querySelectorAll("a[href]"))
      .map((a) => ({
        text: (a.textContent ?? "").trim().slice(0, 80),
        href: (a as HTMLAnchorElement).href,
        rawHref: a.getAttribute("href") ?? "",
      }))
      .filter((a) => /^https?:/.test(a.href))
  );
  const unique = [...new Map(links.map((l) => [l.href, l])).values()];
  const sample = unique.slice(0, 12);
  const results = await Promise.all(sample.map((l) => checkLink(context, l.href)));
  const problems = sample.flatMap((link, i) => brokenLinkFinding(link, results[i] ?? null, page.url()) ?? []);
  problems.forEach(addFinding);
  images.forEach((img) => addFinding(brokenImageFinding(img, page.url())));
  metrics.linksChecked = (metrics.linksChecked ?? 0) + sample.length;
  metrics.brokenLinks = (metrics.brokenLinks ?? 0) + problems.length;
  metrics.brokenImages = (metrics.brokenImages ?? 0) + images.length;

  const failed = problems.length + images.length > 0;
  const unchecked = unique.length - sample.length;
  await recordStep({
    action: "check_links",
    target: page.url(),
    status: failed ? "failed" : "passed",
    detail:
      `Checked ${sample.length} of ${unique.length} links: ${problems.length} broken. ` +
      `${images.length} broken images.` +
      (unchecked > 0 ? ` ${unchecked} links were not checked.` : ""),
    page,
    isFailure: failed,
    durationMs: took(),
  });
}
