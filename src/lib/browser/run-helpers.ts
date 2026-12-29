import type { BrowserContext, Locator, Page } from "playwright";
import { getDb, type FindingSeverity } from "@/lib/db";
import { checkDestructiveControl } from "@/lib/security/action-guard";
import { validateUrlWithDns } from "@/lib/security/url-validator";
import { controlNames } from "./control-names";
import { findEmailField, findField } from "./locate";

export interface Aim {
  cursor: { x: number; y: number };
  box: { x: number; y: number; width: number; height: number };
}

export interface Frame {
  screenshotId: string | null;
  width: number;
  height: number;
  url: string;
  title: string;
}

export interface StepInput {
  action: string;
  target: string;
  status: "passed" | "failed" | "skipped";
  detail: string;
  durationMs: number;
  page?: Page;
  frame?: Frame;
  aim?: Aim | null;
  screenshotLabel?: string;
  isFailure?: boolean;
}

export interface NewFinding {
  category: string;
  severity: FindingSeverity;
  title: string;
  description: string;
  pageUrl: string;
  selector?: string | null;
  evidence?: Record<string, unknown>;
  screenshotId?: string | null;
}

export type AddFinding = (finding: NewFinding) => void;
export type RecordStep = (step: StepInput) => Promise<string | null>;
export type CaptureFrame = (page: Page, label: string, isFailure?: boolean) => Promise<Frame>;

export interface TestCredentials {
  email?: string;
  username?: string;
  password?: string;
}

export function deadClickFinding(
  label: string,
  pageUrl: string,
  screenshotId: string | null,
  kind: "Button" | "Link" = "Button"
): NewFinding {
  return {
    category: kind === "Link" ? "broken_link" : "broken_button",
    severity: "high",
    title: `${kind} does nothing: "${label}"`,
    description:
      `Clicking "${label}" on ${pageUrl} produced no navigation, request, dialog, ` +
      `page change or stored data within a few seconds.`,
    pageUrl,
    screenshotId,
  };
}

/** The first line of an error: Playwright follows it with a log of every request header. */
export function shortReason(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return message.split("\n")[0]!.replace(/^\w+\.\w+: /, "");
}

/** Null when the address is blocked and was never requested. */
export type LinkResult = { status: number } | { error: string } | null;

export async function checkLink(context: BrowserContext, href: string): Promise<LinkResult> {
  // Redirects are followed by hand, so that none can lead to a blocked address.
  const options = { timeout: 7000, maxRedirects: 0 };
  let url = href;
  try {
    for (let hop = 0; hop <= 5; hop++) {
      if (!(await validateUrlWithDns(url)).valid) return null;
      // Headers only: waiting for a whole download would call a large, healthy file unreachable.
      let response = await context.request.head(url, options).catch(() => null);
      // Some servers reject HEAD; one byte is enough to confirm.
      if (!response || response.status() >= 400) {
        response = await context.request.get(url, { ...options, headers: { range: "bytes=0-0" } });
      }
      const next = response.headers().location;
      if (response.status() < 300 || response.status() >= 400 || !next) return { status: response.status() };
      url = new URL(next, url).href;
    }
    return { error: "it redirected more than 5 times" };
  } catch (err) {
    return { error: shortReason(err) };
  }
}

export function brokenLinkFinding(
  link: { text: string; href: string; rawHref: string },
  result: LinkResult,
  pageUrl: string,
  screenshotId: string | null = null
): NewFinding | null {
  if (!result) return null;
  if ("error" in result) {
    return {
      category: "broken_link",
      severity: "high",
      title: `Unreachable link: ${link.rawHref || link.href}`,
      description: `Request to ${link.href} failed: ${result.error}.`,
      pageUrl,
      evidence: { text: link.text, href: link.href },
    };
  }
  if (result.status < 400) return null;
  return {
    category: "broken_link",
    severity: result.status >= 500 ? "critical" : "high",
    title: `Broken link (${result.status}): ${link.rawHref || link.href}`,
    description: `Link "${link.text || link.rawHref}" points to ${link.href} which returned HTTP ${result.status}.`,
    pageUrl,
    selector: `a[href="${link.rawHref}"]`,
    evidence: { text: link.text, href: link.href, status: result.status },
    screenshotId,
  };
}

/** Images that finished loading with nothing to show. One still loading is not broken. */
export function findBrokenImages(page: Page): Promise<Array<{ src: string; alt: string; index: number }>> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll("img"))
      .filter((img) => img.complete && img.naturalWidth === 0)
      .map((img) => ({
        src: img.getAttribute("src") ?? "(no src)",
        alt: img.getAttribute("alt") ?? "",
        index: Array.from(document.images).indexOf(img),
      }))
  );
}

export function brokenImageFinding(
  img: { src: string; alt: string },
  pageUrl: string,
  screenshotId: string | null = null
): NewFinding {
  return {
    category: "broken_image",
    severity: "high",
    title: `Broken image asset: ${img.src}`,
    description: `Image element with src="${img.src}" failed to decode or load (naturalWidth === 0).`,
    pageUrl,
    selector: `img[src="${img.src}"]`,
    evidence: img,
    screenshotId,
  };
}

/** Scrolls an element into view and puts the real mouse on it, returning where it is. */
export async function aimAt(page: Page, locator: Locator): Promise<Aim | null> {
  await locator.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
  const box = await locator.boundingBox();
  if (!box) return null;
  const cursor = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
  await page.mouse.move(cursor.x, cursor.y);
  return {
    cursor,
    box: { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) },
  };
}

/** Scrolls to the bottom a screen at a time, so lazy-loaded content is requested. */
export async function scrollThrough(page: Page): Promise<boolean> {
  const tall = await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight + 40);
  if (!tall) return false;
  for (let i = 0; i < 12; i += 1) {
    const atEnd = await page.evaluate(() => {
      window.scrollBy({ top: window.innerHeight * 0.9, behavior: "instant" });
      return window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
    });
    await page.waitForTimeout(60);
    if (atEnd) break;
  }
  await page
    .waitForFunction(() => Array.from(document.images).every((img) => img.complete), null, { timeout: 2000 })
    .catch(() => {});
  return true;
}

/**
 * Fills and submits the sign-in form with the saved test account. Returns false when
 * the page has no sign-in form. It passes only when the form is gone afterwards.
 */
/** A form that signs someone in. One that creates or resets an account is never filled: that changes the site. */
export function hasSignInForm(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const shown = Array.from(document.querySelectorAll<HTMLInputElement>("input[type='password']")).filter(
      (el) => el.getClientRects().length > 0
    );
    if (shown.length !== 1 || shown[0]!.autocomplete === "new-password") return false;
    if (/sign[-_]?up|regist|reset/i.test(location.pathname + location.search)) return false;
    const button = shown[0]!.form?.querySelector<HTMLInputElement>("[type='submit'], button:not([type])");
    const label = button ? button.textContent || button.value : "";
    return !/sign[\s-]?up|register|create|join|get started|reset|change|set password|delete|remove|close account|deactivate/i.test(label);
  });
}

/** Whether the account got in; null when there was no form to try; "refused" when its button is destructive. */
export async function signIn(
  page: Page,
  creds: TestCredentials,
  recordStep: RecordStep,
  captureFrame: CaptureFrame
): Promise<boolean | "refused" | null> {
  const password = page.locator("input[type='password']:visible").first();
  if (!creds.password || !(creds.email || creds.username)) return null;
  if ((await password.count()) === 0) return null;
  const user = (await findEmailField(page)) ?? (await findField(page, "user")) ?? (await findField(page, "username"));
  if (!user) return null;

  const started = Date.now();
  const ownButtons = page
    .locator("form:has(input[type='password'])")
    .locator("button[type='submit'], button:not([type]), input[type='submit']");
  const submit = (await ownButtons.count()) > 0
    ? ownButtons.first()
    : page.locator("button[type='submit'], input[type='submit']").first();
  const found = (await submit.count()) > 0;
  const safety = found ? checkDestructiveControl(await submit.evaluate(controlNames)) : { blocked: false as const };
  if (safety.blocked) {
    await recordStep({
      action: "safety_guard",
      target: "Authorized test login form",
      status: "skipped",
      detail: `The form's button is "${safety.name!.slice(0, 80)}", so it was not filled or pressed. ${safety.reason}`,
      durationMs: Date.now() - started,
    });
    return "refused";
  }
  await user.fill(creds.email ?? creds.username ?? "");
  await password.fill(creds.password);
  const aim = found ? await aimAt(page, submit) : null;
  const frame = await captureFrame(page, "Test credentials entered");

  let signedIn = false;
  if (aim) {
    await submit.click();
    await password.waitFor({ state: "hidden", timeout: 6000 }).catch(() => {});
    // A form also vanishes for a moment while the page reloads, so look again once it has settled.
    await page.waitForLoadState("domcontentloaded").catch(() => {});
    await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(300);
    signedIn = !(await password.isVisible().catch(() => true));
  }
  const status = signedIn ? "passed" : "skipped";
  const detail = !aim
    ? "Filled the form, but found no submit button."
    : signedIn
      ? "Submitted the saved test sign-in, and the sign-in form is gone."
      : "Could not confirm sign-in: the sign-in form is still on screen.";
  await recordStep({
    action: "login_flow",
    target: "Authorized test login form",
    status,
    detail,
    frame,
    aim,
    durationMs: Date.now() - started,
  });
  if (aim) {
    await recordStep({
      action: "result",
      target: "Authorized test login form",
      status,
      detail: `Page after submitting: ${page.url()}`,
      page,
      durationMs: 0,
    });
  }
  return signedIn;
}

export async function checkControlSignals(
  runId: string,
  abortSignal?: AbortSignal
): Promise<"continue" | "stop"> {
  if (abortSignal?.aborted) {
    throw new Error("Execution timeout exceeded");
  }
  const db = getDb();
  let run = await db.getTestRunByIdUnsafe(runId);
  if (!run) return "stop";

  if (run.control_signal === "stop") {
    return "stop";
  }

  if (run.control_signal === "pause") {
    await db.updateTestRun(runId, {
      status: "paused",
      current_action: "Paused by user — waiting for resume or stop",
    });

    const pauseStart = Date.now();
    let ticks = 0;
    while (Date.now() - pauseStart < 300_000) {
      if (abortSignal?.aborted) {
        throw new Error("Execution timeout exceeded");
      }
      await new Promise((r) => setTimeout(r, 400));
      ticks += 1;
      if (ticks % 20 === 0) {
        await db.renewRunLease(runId, 60);
      }
      run = await db.getTestRunByIdUnsafe(runId);
      if (!run || run.control_signal === "stop") {
        return "stop";
      }
      if (run.control_signal === "resume") {
        await db.updateTestRun(runId, {
          status: "running",
          control_signal: "none",
          current_action: "Resumed execution",
        });
        return "continue";
      }
    }
    return "stop";
  }

  return "continue";
}
