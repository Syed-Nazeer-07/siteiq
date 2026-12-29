import type { BrowserContext, Frame as BrowserFrame, Locator, Page, Response } from "playwright";
import { getDb, type RunMetrics, type TestRunRecord } from "@/lib/db";
import { checkDestructiveControl, checkDestructiveElementTarget } from "@/lib/security/action-guard";
import { detectCaptchaOrBotChallenge } from "./captcha-detector";
import { clickAndObserve } from "./click-effect";
import { controlNames } from "./control-names";
import { findControl, findEmailField, findField } from "./locate";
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
  shortReason,
  hasSignInForm,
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

/**
 * Looser matching can reach a control the typed words did not describe, so its own
 * name is checked too. Records the refusal and returns true when it must not be pressed.
 */
async function refuseRisky(
  locator: Locator,
  asked: string,
  recordStep: RecordStep,
  took: () => number
): Promise<boolean> {
  const safety = checkDestructiveControl(await locator.evaluate(controlNames));
  if (!safety.blocked) return false;
  await recordStep({
    action: "safety_guard",
    target: asked,
    status: "skipped",
    detail: `"${asked}" matched "${safety.name!.slice(0, 80)}". ${safety.reason}`,
    durationMs: took(),
  });
  return true;
}

/** Clicks and waits out any page load it starts, noting the status the new page answered with. */
async function follow(page: Page, locator: Locator) {
  let status = 0;
  let moved = false;
  const onResponse = (res: Response) => {
    if (res.request().isNavigationRequest() && res.frame() === page.mainFrame()) status = res.status();
  };
  const onMove = (frame: BrowserFrame) => {
    if (frame === page.mainFrame()) moved = true;
  };
  page.on("response", onResponse).on("framenavigated", onMove);
  try {
    const effect = await clickAndObserve(page, locator);
    // Some pages only move on once a request of their own has answered.
    if (effect && !moved) {
      await page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 2000 }).catch(() => {});
    }
    return { effect, status };
  } finally {
    page.off("response", onResponse).off("framenavigated", onMove);
  }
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
        const link = await findControl(page, keyword, ["link", "button", "menuitem", "tab"]);
        if (link && (await refuseRisky(link, step.keyword, recordStep, took))) continue;
        if (link) {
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
              `No visible link or button named "${step.keyword}" on ${from}.` +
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
        const locator = await findControl(page, step.target);
        if (!locator) {
          const shotId = await recordStep({
            action: "click",
            target: step.target,
            status: "failed",
            detail: `No visible control named "${step.target}" on ${page.url()}`,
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

        if (await refuseRisky(locator, step.target, recordStep, took)) continue;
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
        const field = await findField(page, step.target);
        if (field) {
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
        const form = await hasSignInForm(page);
        if (form) ctx.metrics.signInPage = page.url();
        const outcome = allowed ? await signIn(page, ctx.decryptedCreds!, recordStep, captureFrame) : null;
        if (typeof outcome === "boolean") ctx.metrics.signedIn = outcome;
        if (outcome === null) {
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
        detail: shortReason(err),
        page,
        isFailure: true,
        durationMs: took(),
      });
      addFinding({
        category: "step_failure",
        severity: "high",
        title: `Step failed: ${step.description}`,
        description: shortReason(err),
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

  const email = await findEmailField(page);
  if (!email) {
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
