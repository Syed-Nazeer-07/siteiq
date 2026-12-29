import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Page, type Response } from "playwright";
import { analyzeRunFindings } from "@/lib/ai";
import { checkRobotsTxtAllowed } from "@/lib/competitors/robots";
import { getDb, type FindingRecord, type FindingSeverity, type RunMetrics, type TestRunRecord } from "@/lib/db";
import { checkDestructiveControl, checkDestructiveInstruction, isSafeUnpromptedControl } from "@/lib/security/action-guard";
import { decryptSecretJson, redactSecrets } from "@/lib/security/redactor";
import { validateUrlWithDns } from "@/lib/security/url-validator";
import { getEgressProxyUrl } from "@/lib/security/egress-proxy";
import { saveArtifactBuffer } from "@/lib/storage";
import { detectCaptchaOrBotChallenge } from "./captcha-detector";
import { clickAndObserve } from "./click-effect";
import { controlNames } from "./control-names";
import { runVerdict } from "@/lib/verdict";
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
  type Frame,
  type LinkResult,
  type StepInput,
} from "./run-helpers";
import { executeScriptedSteps } from "./scripted-steps";
import { compileNaturalLanguageTest, type CompiledStepAction } from "./nl-compiler";
import type {
  BrowserExecutionProvider,
  BrowserExecutionResult,
  BrowserTestExecutionInput,
  CompetitorCaptureResult,
} from "./provider";

const MAX_BUTTON_CHECKS = 8;

export function findCachedChromiumExecutable(): string | undefined {
  if (process.env.PLAYWRIGHT_EXECUTABLE_PATH && fs.existsSync(process.env.PLAYWRIGHT_EXECUTABLE_PATH)) {
    return process.env.PLAYWRIGHT_EXECUTABLE_PATH;
  }

  try {
    const defaultPath = chromium.executablePath();
    if (defaultPath && fs.existsSync(defaultPath)) {
      return defaultPath;
    }
  } catch {
    // Fallback to scanning cache
  }

  const cacheRoots = [
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "ms-playwright") : "",
    path.join(os.homedir(), "AppData", "Local", "ms-playwright"),
    path.join(os.homedir(), ".cache", "ms-playwright"),
  ].filter(Boolean);

  for (const root of cacheRoots) {
    if (!fs.existsSync(root)) continue;
    try {
      const entries = fs.readdirSync(root).sort().reverse();
      for (const entry of entries) {
        const candidates = [
          path.join(root, entry, "chrome-win64", "chrome.exe"),
          path.join(root, entry, "chrome-win", "chrome.exe"),
          path.join(root, entry, "chrome-headless-shell-win64", "chrome-headless-shell.exe"),
          path.join(root, entry, "chrome-linux", "chrome"),
          path.join(root, entry, "chrome-headless-shell-linux64", "chrome-headless-shell"),
        ];
        for (const c of candidates) {
          if (fs.existsSync(c)) return c;
        }
      }
    } catch {
      // Ignore unreadable directories
    }
  }

  const systemCandidates = [
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/chromium",
    "/usr/bin/google-chrome",
  ];
  for (const c of systemCandidates) {
    if (fs.existsSync(/*turbopackIgnore: true*/ c)) return c;
  }

  return undefined;
}

/**
 * Linux refuses to start a file that is still being written (ETXTBSY). That happens
 * on a cold server while the browser is being unpacked, so wait and try again.
 */
export async function retryBusyBinary<T>(start: () => Promise<T>, waitMs = 300, attempts = 6): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await start();
    } catch (err) {
      if (attempt >= attempts || !String(err).includes("ETXTBSY")) throw err;
      await new Promise((resolve) => setTimeout(resolve, waitMs * attempt));
    }
  }
}

/*
 * The unpacking library returns the path as soon as the file exists, even half
 * written, so every launch in this process must wait on the same unpack.
 */
let unpacking: Promise<string> | null = null;

/**
 * The serverless build asks for software OpenGL, which draws every frame so slowly on a small
 * server that screenshots time out. Without these two flags WebGL still works.
 */
export function serverlessArgs(args: string[]): string[] {
  return args.filter((arg) => !/^--use-(gl|angle)=/.test(arg));
}

export async function launchIsolatedBrowser(): Promise<Browser> {
  // All traffic goes through the checking proxy, including loopback ("<-loopback>").
  const proxy = { server: await getEgressProxyUrl(), bypass: "<-loopback>" };
  const webRtc = "--force-webrtc-ip-handling-policy=disable_non_proxied_udp";

  if (process.env.VERCEL) {
    const { default: serverless } = await import("@sparticuz/chromium");
    unpacking ??= serverless.executablePath().catch((err: unknown) => {
      unpacking = null;
      throw err;
    });
    const executablePath = await unpacking;
    return retryBusyBinary(() =>
      chromium.launch({ headless: true, proxy, executablePath, args: [...serverlessArgs(serverless.args), webRtc] })
    );
  }

  return chromium.launch({
    headless: true,
    proxy,
    executablePath: findCachedChromiumExecutable(),
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu", webRtc],
  });
}

/**
 * The worker runs under tsx, which wraps named functions in a `__name` helper. Functions
 * sent into a page keep those calls, so the page needs the helper too. Passed as text so
 * it is not wrapped itself.
 */
const PAGE_NAME_HELPER = "globalThis.__name = (target) => target;";

async function installSsrfGuards(context: BrowserContext): Promise<void> {
  await context.route("**/*", async (route) => {
    const reqUrl = route.request().url();
    if (reqUrl.startsWith("data:") || reqUrl.startsWith("blob:") || reqUrl === "about:blank") {
      await route.continue();
      return;
    }
    const validation = await validateUrlWithDns(reqUrl);
    if (!validation.valid) {
      await route.abort("blockedbyclient");
      return;
    }
    await route.continue();
  });
}

/** Elements that show stored test credentials, to be blacked out of screenshots. */
async function secretMasks(page: Page, secrets: string[]) {
  if (secrets.length === 0) return [];
  await page
    .evaluate((values) => {
      for (const el of document.querySelectorAll("input, textarea")) {
        if (values.includes((el as HTMLInputElement).value)) el.setAttribute("data-siteiq-secret", "");
      }
    }, secrets)
    .catch(() => {});
  return [page.locator("[data-siteiq-secret]"), ...secrets.map((value) => page.getByText(value))];
}

async function captureAndPersistScreenshot(
  page: Page,
  workspaceId: string,
  runId: string | null,
  snapshotId: string | null,
  label: string,
  isFailure = false,
  fullPage = false,
  secrets: string[] = []
): Promise<{ id: string; width: number; height: number } | null> {
  try {
    const viewport = page.viewportSize() ?? { width: 1440, height: 900 };
    const usePng = isFailure || fullPage;
    const mask = await secretMasks(page, secrets);
    const options = { mask, maskColor: "#1f2a2c", timeout: 10000 };
    const buffer = usePng
      ? await page.screenshot({ ...options, type: "png", fullPage })
      : await page.screenshot({ ...options, type: "jpeg", quality: 78 });
    const ext = usePng ? "png" : "jpg";
    const mimeType = usePng ? "image/png" : "image/jpeg";
    const key = `${workspaceId}/${runId ?? snapshotId ?? "misc"}/${crypto.randomUUID()}.${ext}`;
    await saveArtifactBuffer(key, buffer, mimeType);
    const rec = await getDb().createScreenshot({
      workspace_id: workspaceId,
      run_id: runId,
      snapshot_id: snapshotId,
      storage_key: key,
      mime_type: mimeType,
      width: viewport.width,
      height: viewport.height,
      byte_size: buffer.byteLength,
      label,
      is_failure: isFailure,
    });
    return { id: rec.id, width: viewport.width, height: viewport.height };
  } catch (err) {
    // The test goes on without the picture, but the reason has to reach the logs.
    const reason = String(err instanceof Error ? err.message : err).replace(/\n[\s\S]*/, "");
    console.warn(`[screenshot] not saved for run ${runId ?? snapshotId}: ${redactSecrets(reason, secrets)}`);
    return null;
  }
}

function computeHealthScore(findings: Array<{ severity: FindingSeverity }>): number {
  let score = 100;
  for (const f of findings) {
    if (f.severity === "critical") score -= 18;
    else if (f.severity === "high") score -= 10;
    else if (f.severity === "medium") score -= 4;
    else if (f.severity === "low") score -= 1;
  }
  return Math.max(0, Math.min(100, Math.round(score)));
}

/** `/#pricing` is a place on `/`, not another page; `/#/pricing` is a hash router's page. */
function pageAddress(href: string): string {
  const url = new URL(href);
  if (!/^#[!/]/.test(url.hash)) url.hash = "";
  return url.href;
}

export class PlaywrightBrowserProvider implements BrowserExecutionProvider {
  readonly name = "playwright";

  async executeTestRun(input: BrowserTestExecutionInput): Promise<BrowserExecutionResult> {
    const db = getDb();
    const { run, website, testCases, abortSignal } = input;
    const startTime = Date.now();
    const maxTimeoutMs = run.timeout_ms || Number(process.env.SITEIQ_RUN_TIMEOUT_MS ?? 240_000);

    const urlCheck = await validateUrlWithDns(run.target_url);
    if (!urlCheck.valid) {
      await db.updateTestRun(run.id, {
        status: "failed",
        current_action: "Blocked by SSRF policy",
        summary: urlCheck.reason ?? "Target URL failed SSRF validation",
        completed_at: new Date().toISOString(),
      });
      return {
        status: "failed",
        healthScore: 0,
        summary: urlCheck.reason ?? "Blocked by SSRF policy",
      };
    }

    const decryptedCreds = decryptSecretJson<{ email?: string; username?: string; password?: string }>(
      website.encrypted_credentials
    );
    const secretList = [
      decryptedCreds?.password ?? "",
      decryptedCreds?.email ?? "",
      decryptedCreds?.username ?? "",
    ].filter(Boolean);

    const collectedFindings: Array<{
      category: string;
      severity: FindingSeverity;
      title: string;
      description: string;
      pageUrl: string;
      selector?: string | null;
      evidence?: Record<string, unknown>;
      screenshotId?: string | null;
    }> = [];

    // A run picked up again after a crash keeps what it already recorded.
    const earlierSteps = run.attempt_count > 1 ? await db.listExecutionSteps(run.workspace_id, run.id) : [];
    const earlierFindings = run.attempt_count > 1 ? await db.listFindingsForRun(run.workspace_id, run.id) : [];
    const persistedFindings: FindingRecord[] = [...earlierFindings];
    let saving: Promise<unknown> = Promise.resolve();
    let saveError: unknown = null;

    const recordedFindingKeys = new Set<string>(
      earlierFindings.map((f) => `${f.category}|${f.page_url}|${f.title}|${f.selector ?? ""}`)
    );
    const addFinding = (item: (typeof collectedFindings)[number]) => {
      const key = `${item.category}|${item.pageUrl}|${item.title}|${item.selector ?? ""}`;
      if (recordedFindingKeys.has(key)) return;
      recordedFindingKeys.add(key);
      const finding = { ...item, description: redactSecrets(item.description, secretList) };
      collectedFindings.push(finding);
      saving = saving
        .then(async () => {
          persistedFindings.push(
            await db.createFinding({
              workspace_id: run.workspace_id,
              run_id: run.id,
              website_id: run.website_id,
              category: finding.category,
              severity: finding.severity,
              title: redactSecrets(finding.title, secretList),
              description: finding.description,
              evidence_json: finding.evidence ?? {},
              page_url: redactSecrets(finding.pageUrl, secretList),
              selector: finding.selector ?? null,
              screenshot_id: finding.screenshotId ?? null,
            })
          );
        })
        .catch((err: unknown) => {
          saveError = err;
        });
    };

    const metrics: RunMetrics = {
      pagesCrawled: 0,
      linksChecked: 0,
      brokenLinks: 0,
      brokenImages: 0,
      jsErrors: 0,
      failedRequests: 0,
      a11yIssues: 0,
      responsiveIssues: 0,
      redirectsDetected: 0,
    };

    let stepCounter = earlierSteps.length;

    const captureFrame = async (page: Page, label: string, isFailure = false): Promise<Frame> => {
      const size = page.viewportSize() ?? { width: 1440, height: 900 };
      const url = redactSecrets(page.url(), secretList);
      const title = redactSecrets(await page.title().catch(() => ""), secretList);
      const shot = await captureAndPersistScreenshot(
        page,
        run.workspace_id,
        run.id,
        null,
        redactSecrets(label, secretList),
        isFailure,
        false,
        secretList
      );
      return { screenshotId: shot?.id ?? null, width: size.width, height: size.height, url, title };
    };

    const outcomes: Array<{ action: string; status: string }> = [];
    const recordStep = async (params: StepInput) => {
      outcomes.push({ action: params.action, status: params.status });
      stepCounter += 1;
      const number = stepCounter;
      // `frame` is one taken before the action, so the pointer is drawn on what was actually clicked.
      const frame =
        params.frame ??
        (params.page
          ? await captureFrame(
              params.page,
              params.screenshotLabel ?? `${params.action}: ${params.target}`,
              Boolean(params.isFailure)
            )
          : null);
      await db.createExecutionStep({
        workspace_id: run.workspace_id,
        run_id: run.id,
        step_number: number,
        action: params.action,
        target: redactSecrets(params.target, secretList),
        status: params.status,
        detail: redactSecrets(params.detail, secretList),
        cursor_x: params.aim?.cursor.x ?? null,
        cursor_y: params.aim?.cursor.y ?? null,
        viewport_width: frame?.width ?? 1440,
        viewport_height: frame?.height ?? 900,
        screenshot_id: frame?.screenshotId ?? null,
        duration_ms: params.durationMs,
        meta_json: frame ? { url: frame.url, title: frame.title, box: params.aim?.box ?? null } : null,
      });
      return frame?.screenshotId ?? null;
    };

    const notUnderstood: string[] = [];
    let browser: Browser | null = null;
    const onAbort = () => {
      if (browser) void browser.close().catch(() => {});
    };
    abortSignal?.addEventListener("abort", onAbort, { once: true });
    try {
      await db.updateTestRun(run.id, { current_action: "Starting the browser" });
      browser = await launchIsolatedBrowser();
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        userAgent: "SiteIQ-Automated-Tester/1.0 (+https://siteiq.local)",
      });
      await installSsrfGuards(context);
      await context.addInitScript(PAGE_NAME_HELPER);

      const page = await context.newPage();
      page.setDefaultTimeout(15000);

      page.on("pageerror", (err) => {
        metrics.jsErrors = (metrics.jsErrors ?? 0) + 1;
        addFinding({
          category: "js_error",
          severity: "high",
          title: `Uncaught JavaScript error: ${err.message.slice(0, 100)}`,
          description: err.stack?.slice(0, 500) ?? err.message,
          pageUrl: page.url(),
          evidence: { message: err.message },
        });
      });

      page.on("console", (msg) => {
        if (msg.type() === "error") {
          const txt = msg.text();
          if (txt.includes("Failed to load resource")) return;
          metrics.jsErrors = (metrics.jsErrors ?? 0) + 1;
          addFinding({
            category: "js_error",
            severity: "medium",
            title: `Console error: ${txt.slice(0, 100)}`,
            description: txt.slice(0, 500),
            pageUrl: page.url(),
            evidence: { consoleText: txt },
          });
        }
      });

      page.on("requestfailed", (req) => {
        const reason = req.failure()?.errorText ?? "Request failed";
        if (reason === "net::ERR_ABORTED") return;
        metrics.failedRequests = (metrics.failedRequests ?? 0) + 1;
        addFinding({
          category: "network_error",
          severity: "high",
          title: `Failed network request (${req.resourceType()})`,
          description: `${req.method()} ${req.url()} failed: ${reason}`,
          pageUrl: page.url(),
          evidence: { url: req.url(), resourceType: req.resourceType(), reason },
        });
      });

      page.on("response", (res) => {
        const status = res.status();
        const url = res.url();
        if (status >= 400) {
          const rType = res.request().resourceType();
          metrics.failedRequests = (metrics.failedRequests ?? 0) + 1;
          addFinding({
            category: "network_error",
            severity: status >= 500 ? "critical" : rType === "document" ? "high" : "medium",
            title: `HTTP ${status} on ${rType} request`,
            description: `Resource ${url} returned HTTP ${status}.`,
            pageUrl: page.url(),
            evidence: { url, status, resourceType: rType },
          });
        }
      });

      if (run.mode === "nl" || (run.mode === "custom" && testCases.length > 0)) {
        const compiledPlan: CompiledStepAction[] = [];

        if (run.mode === "nl") {
          const compiled = compileNaturalLanguageTest(run.nl_prompt ?? "", run.target_url);
          if (compiled.blockedReason) {
            await recordStep({
              action: "safety_guard",
              target: run.nl_prompt ?? "",
              status: "failed",
              detail: compiled.blockedReason,
              durationMs: 5,
            });
            await db.updateTestRun(run.id, {
              status: "failed",
              current_action: "Blocked by safety guard",
              summary: compiled.blockedReason,
              completed_at: new Date().toISOString(),
            });
            return { status: "failed", healthScore: 0, summary: compiled.blockedReason };
          }
          compiledPlan.push(...compiled.steps);
          notUnderstood.push(...compiled.notUnderstood);
        } else {
          for (const tc of testCases.filter((c) => c.enabled)) {
            const safety = checkDestructiveInstruction(tc.instruction);
            if (safety.blocked) {
              await recordStep({
                action: "safety_guard",
                target: tc.name,
                status: "skipped",
                detail: safety.reason ?? "Blocked destructive test case",
                durationMs: 5,
              });
              continue;
            }
            const c = compileNaturalLanguageTest(tc.instruction, run.target_url);
            compiledPlan.push(...c.steps);
            notUnderstood.push(...c.notUnderstood);
          }
        }

        for (const clause of notUnderstood) {
          await recordStep({
            action: "not_understood",
            target: clause,
            status: "skipped",
            detail: `SiteIQ did not understand "${clause}", so it was not tested.`,
            durationMs: 0,
          });
        }

        const result = await executeScriptedSteps({
          run,
          website,
          page,
          context,
          steps: compiledPlan,
          decryptedCreds,
          metrics,
          addFinding,
          recordStep,
          captureFrame,
          audits: {
            accessibility: () => this.runAccessibilityCheck(page, metrics, addFinding, recordStep),
            responsive: () => this.runResponsiveChecks(page, metrics, addFinding, recordStep),
          },
          startTime,
          maxTimeoutMs,
          abortSignal,
        });

        if (result === "stopped" || result === "captcha") {
          const finalStatus = result === "captcha" ? "blocked_by_captcha" : "stopped";
          return {
            status: finalStatus,
            healthScore: computeHealthScore(collectedFindings),
            summary:
              finalStatus === "blocked_by_captcha"
                ? "Execution halted because an anti-bot or CAPTCHA challenge was detected."
                : "Execution stopped by user.",
          };
        }
      } else {
        const result = await this.executeAutomaticAudit({
          run,
          website,
          page,
          context,
          decryptedCreds,
          metrics,
          addFinding,
          recordStep,
          captureFrame,
          startTime,
          maxTimeoutMs,
          abortSignal,
        });

        if (result === "stopped" || result === "captcha") {
          const finalStatus = result === "captcha" ? "blocked_by_captcha" : "stopped";
          return {
            status: finalStatus,
            healthScore: computeHealthScore(collectedFindings),
            summary:
              finalStatus === "blocked_by_captcha"
                ? "Execution halted because an anti-bot or CAPTCHA challenge was detected."
                : "Execution stopped by user.",
          };
        }
      }

      if (abortSignal?.aborted) {
        throw new Error("Execution timeout exceeded");
      }

      await saving;
      if (saveError) throw saveError;

      const healthScore = computeHealthScore(persistedFindings);

      // Regression comparison against previous completed run
      const prevRun = await db.getPreviousCompletedRun(run.workspace_id, run.website_id, run.id);
      let regressionDetected = false;
      if (prevRun && prevRun.health_score !== null) {
        const prevFindings = await db.listFindingsForRun(run.workspace_id, prevRun.id);
        const prevCritHigh = prevFindings.filter(
          (f) => f.severity === "critical" || f.severity === "high"
        ).length;
        const currCritHigh = persistedFindings.filter(
          (f) => f.severity === "critical" || f.severity === "high"
        ).length;
        if (prevRun.health_score - healthScore >= 10 || currCritHigh > prevCritHigh) {
          regressionDetected = true;
        }
      }

      const aiAnalysis = await analyzeRunFindings(
        { ...run, health_score: healthScore },
        persistedFindings,
        metrics
      );

      for (const issue of aiAnalysis.prioritizedIssues) {
        await db.updateFinding(run.workspace_id, issue.findingId, {
          ai_explanation: issue.likelyCause,
          ai_fix: issue.suggestedFix,
        });
      }

      const left = metrics.pagesSkippedForTime ?? 0;
      metrics.verdict = runVerdict(
        outcomes,
        persistedFindings.map((f) => f.severity),
        left > 0
      );
      let summary = aiAnalysis.executiveSummary;
      if (left) {
        summary += ` The time limit was near, so ${left} linked ${left === 1 ? "page was" : "pages were"} not checked.`;
      }
      if (notUnderstood.length) {
        const parts = notUnderstood.map((c) => `"${redactSecrets(c, secretList)}"`).join(", ");
        summary = `Not tested, because SiteIQ did not understand it: ${parts}. ${summary}`;
      }

      const finalStatus = "completed";
      await db.updateTestRun(run.id, {
        status: finalStatus,
        current_action: "Completed",
        health_score: healthScore,
        summary,
        ai_analysis_json: aiAnalysis as unknown as Record<string, unknown>,
        metrics_json: metrics,
        regression_from_run_id: prevRun?.id ?? null,
        regression_detected: regressionDetected,
        completed_at: new Date().toISOString(),
      });

      if (regressionDetected) {
        await db.createNotification({
          workspace_id: run.workspace_id,
          type: "regression_detected",
          severity: "high",
          title: `Regression detected on ${website.name}`,
          message: `Health score changed from ${prevRun?.health_score ?? "N/A"} to ${healthScore}/100 with ${persistedFindings.length} findings.`,
          entity_type: "test_run",
          entity_id: run.id,
        });
      }

      return {
        status: finalStatus,
        healthScore,
        summary,
      };
    } catch (err) {
      if (abortSignal?.aborted) {
        throw err;
      }
      let message = redactSecrets(
        err instanceof Error ? err.message : "Browser worker execution failed",
        secretList
      );
      if (message.startsWith("browserType.launch")) {
        console.error("[run] Browser did not start:", message);
        message = "The test browser could not start on the server. Run the test again.";
      }
      await db.updateTestRun(run.id, {
        status: "failed",
        current_action: "Execution failed",
        summary: message,
        metrics_json: metrics,
        completed_at: new Date().toISOString(),
      });
      return {
        status: "failed",
        healthScore: computeHealthScore(collectedFindings),
        summary: message,
      };
    } finally {
      await saving;
      abortSignal?.removeEventListener("abort", onAbort);
      if (browser) {
        await browser.close().catch(() => {});
      }
    }
  }

  private async executeAutomaticAudit(ctx: {
    run: TestRunRecord;
    website: { is_authorized: boolean; ownership_confirmed: boolean };
    page: Page;
    context: BrowserContext;
    decryptedCreds: { email?: string; username?: string; password?: string } | null;
    metrics: RunMetrics;
    addFinding: (item: {
      category: string;
      severity: FindingSeverity;
      title: string;
      description: string;
      pageUrl: string;
      selector?: string | null;
      evidence?: Record<string, unknown>;
      screenshotId?: string | null;
    }) => void;
    recordStep: (params: StepInput) => Promise<string | null>;
    captureFrame: (page: Page, label: string, isFailure?: boolean) => Promise<Frame>;
    startTime: number;
    maxTimeoutMs: number;
    abortSignal?: AbortSignal;
  }): Promise<"ok" | "stopped" | "captcha"> {
    const db = getDb();
    const { run, page, context, metrics, addFinding, recordStep } = ctx;
    const baseOrigin = new URL(run.target_url).origin;

    const visited = new Set<string>();
    const queue: string[] = [pageAddress(run.target_url)];
    /** How each queued page was linked, so it can be reached by clicking the link. */
    const linkFor = new Map<string, { raw: string; text: string }>();
    const maxPages = 5;
    /** Stop opening pages early enough to save the results before the hard limit. */
    const crawlUntil = ctx.startTime + Math.max(ctx.maxTimeoutMs - 30_000, ctx.maxTimeoutMs / 2);
    /** One request per address, however many pages link to it. */
    const linkResults = new Map<string, Promise<LinkResult>>();

    const halted = async () => {
      if ((await checkControlSignals(run.id, ctx.abortSignal)) !== "stop") return false;
      await db.updateTestRun(run.id, {
        status: "stopped",
        current_action: "Stopped by user",
        completed_at: new Date().toISOString(),
      });
      return true;
    };

    while (queue.length > 0 && visited.size < maxPages) {
      if (Date.now() > crawlUntil && visited.size > 0) {
        metrics.pagesSkippedForTime = Math.min(queue.length, maxPages - visited.size);
        break;
      }
      const sig = await checkControlSignals(run.id, ctx.abortSignal);
      if (sig === "stop") {
        await db.updateTestRun(run.id, {
          status: "stopped",
          current_action: "Stopped by user",
          completed_at: new Date().toISOString(),
        });
        return "stopped";
      }

      const targetUrl = queue.shift()!;
      if (visited.has(targetUrl)) continue;
      visited.add(targetUrl);

      await db.updateTestRun(run.id, { current_action: `Navigating to ${targetUrl}` });
      const navStart = Date.now();
      let responseStatus = 0;
      let redirectCount = 0;

      try {
        // Follow the link the way a visitor would when it is on screen; otherwise open the address.
        let res: Response | null = null;
        const link = linkFor.get(targetUrl);
        if (link) {
          const anchor = page.locator(`a[href=${JSON.stringify(link.raw)}]:not([target="_blank"]):visible`).first();
          if (
            (await anchor.count().catch(() => 0)) > 0 &&
            !checkDestructiveControl(await anchor.evaluate(controlNames)).blocked
          ) {
            const aim = await aimAt(page, anchor);
            if (aim) {
              const frame = await ctx.captureFrame(page, `Before clicking "${link.text || link.raw}"`);
              [res] = await Promise.all([
                page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 8000 }).catch(() => null),
                anchor.click({ timeout: 5000 }).catch(() => {}),
              ]);
              await recordStep({
                action: "click",
                target: link.text || link.raw,
                status: "passed",
                detail: res ? `Clicked the link to ${targetUrl}` : "The click did not load a new page; opening the address instead",
                frame,
                aim,
                durationMs: Date.now() - navStart,
              });
            }
          }
        }
        res ??= await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 20000 });
        await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
        responseStatus = res?.status() ?? 0;

        // Inspect redirect chain
        let req = res?.request() ?? null;
        const chain: string[] = [];
        while (req?.redirectedFrom()) {
          redirectCount += 1;
          req = req.redirectedFrom();
          if (req) chain.unshift(req.url());
        }
        if (redirectCount > 0) {
          metrics.redirectsDetected = (metrics.redirectsDetected ?? 0) + redirectCount;
          if (redirectCount >= 2) {
            addFinding({
              category: "redirect",
              severity: "medium",
              title: `Redirect chain (${redirectCount} hops) before landing on ${page.url()}`,
              description: `Navigation from ${targetUrl} traversed ${redirectCount} redirects: ${chain.join(" -> ")} -> ${page.url()}.`,
              pageUrl: targetUrl,
              evidence: { chain, finalUrl: page.url(), hops: redirectCount },
            });
          }
        }
      } catch (err) {
        if (ctx.abortSignal?.aborted) {
          throw err;
        }
        const shotId = await recordStep({
          action: "navigate",
          target: targetUrl,
          status: "failed",
          detail: err instanceof Error ? err.message : "Navigation error",
          page,
          isFailure: true,
          durationMs: Date.now() - navStart,
        });
        addFinding({
          category: "broken_link",
          severity: "critical",
          title: `Failed to load page ${targetUrl}`,
          description: err instanceof Error ? err.message : "Navigation timed out or failed",
          pageUrl: targetUrl,
          screenshotId: shotId,
        });
        continue;
      }

      const captcha = await detectCaptchaOrBotChallenge(page);
      if (captcha.detected) {
        const shotId = await recordStep({
          action: "captcha_check",
          target: targetUrl,
          status: "failed",
          detail: captcha.evidence ?? "CAPTCHA detected; halting respectfully",
          page,
          isFailure: true,
          durationMs: Date.now() - navStart,
        });
        addFinding({
          category: "bot_protection",
          severity: "info",
          title: `Blocked by ${captcha.provider ?? "CAPTCHA"}`,
          description: `${captcha.evidence}. SiteIQ never bypasses CAPTCHAs or anti-bot gates.`,
          pageUrl: page.url(),
          screenshotId: shotId,
        });
        await db.updateTestRun(run.id, {
          status: "blocked_by_captcha",
          current_action: `Halted on ${captcha.provider ?? "CAPTCHA"}`,
          completed_at: new Date().toISOString(),
        });
        return "captcha";
      }

      metrics.pagesCrawled = (metrics.pagesCrawled ?? 0) + 1;
      const pageShotId = await recordStep({
        action: "navigate",
        target: page.url(),
        status: responseStatus >= 400 ? "failed" : "passed",
        detail: `Loaded with HTTP ${responseStatus}`,
        page,
        screenshotLabel: `Page snapshot: ${new URL(page.url()).pathname || "/"}`,
        isFailure: responseStatus >= 400,
        durationMs: Date.now() - navStart,
      });

      // Performance telemetry on entry page
      if (metrics.pagesCrawled === 1) {
        const perf = await page.evaluate(() => {
          const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
          const paints = performance.getEntriesByType("paint");
          const fcp = paints.find((p) => p.name === "first-contentful-paint");
          return {
            ttfbMs: nav ? Math.round(nav.responseStart - nav.requestStart) : 0,
            domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : 0,
            loadEventMs: nav ? Math.round(nav.loadEventEnd || nav.domComplete) : 0,
            fcpMs: fcp ? Math.round(fcp.startTime) : 0,
          };
        });
        metrics.ttfbMs = perf.ttfbMs;
        metrics.domContentLoadedMs = perf.domContentLoadedMs;
        metrics.loadEventMs = perf.loadEventMs;
        metrics.lcpMs = perf.fcpMs || perf.domContentLoadedMs;

        if (perf.loadEventMs > 4000) {
          addFinding({
            category: "performance",
            severity: "medium",
            title: `Slow page load (${perf.loadEventMs}ms)`,
            description: `Total load time exceeded 4000ms (TTFB: ${perf.ttfbMs}ms, DOMContentLoaded: ${perf.domContentLoadedMs}ms).`,
            pageUrl: page.url(),
            evidence: perf,
          });
        }
      }

      if (await halted()) return "stopped";

      // Scroll the whole page first, so lazy images are not mistaken for broken ones.
      await db.updateTestRun(run.id, { current_action: `Scrolling through ${page.url()}` });
      const scrollStart = Date.now();
      if (await scrollThrough(page)) {
        await recordStep({
          action: "scroll",
          target: page.url(),
          status: "passed",
          detail: "Scrolled to the bottom of the page",
          page,
          durationMs: Date.now() - scrollStart,
        });
      }

      // Check broken images
      const linkCheckStart = Date.now();
      await db.updateTestRun(run.id, { current_action: `Checking images & assets on ${page.url()}` });
      const brokenImgs = await findBrokenImages(page);
      if (brokenImgs.length > 0) {
        metrics.brokenImages = (metrics.brokenImages ?? 0) + brokenImgs.length;
        for (const img of brokenImgs) addFinding(brokenImageFinding(img, page.url(), pageShotId));
      }

      // Inspect links and buttons on page
      await db.updateTestRun(run.id, { current_action: `Inspecting links and buttons on ${page.url()}` });
      const domLinks = await page.evaluate((origin) => {
        const anchors = Array.from(document.querySelectorAll("a[href]")).map((a) => {
          const href = (a as HTMLAnchorElement).href;
          const rawHref = a.getAttribute("href") ?? "";
          return {
            text: (a.textContent ?? "").trim().slice(0, 80),
            href,
            rawHref,
            sameOrigin: href.startsWith(origin),
          };
        });
        const deadButtons = Array.from(document.querySelectorAll("button, a[role='button']")).filter((el) => {
          const tag = el.tagName.toLowerCase();
          if (tag === "a") {
            const raw = (el.getAttribute("href") ?? "").trim();
            return raw === "" || raw === "#" || raw.startsWith("javascript:void");
          }
          return false;
        }).map((el) => ({
          text: (el.textContent ?? "").trim().slice(0, 80),
        }));
        return { anchors, deadButtons };
      }, baseOrigin);

      for (const dbBtn of domLinks.deadButtons) {
        addFinding({
          category: "broken_button",
          severity: "medium",
          title: `Non-navigable button link: "${dbBtn.text || "unnamed"}"`,
          description: `Anchor styled as button uses placeholder href ("#" or empty).`,
          pageUrl: page.url(),
          evidence: dbBtn,
        });
      }

      // Check unique links (same-origin first) up to 12 per page
      const linksToVerify = Array.from(
        new Map(
          domLinks.anchors
            .filter((a) => a.href.startsWith("http://") || a.href.startsWith("https://"))
            .map((a) => [pageAddress(a.href), a])
        ).values()
      ).slice(0, 12);

      for (const link of linksToVerify) {
        metrics.linksChecked = (metrics.linksChecked ?? 0) + 1;
        const address = pageAddress(link.href);
        if (link.sameOrigin && !visited.has(address) && !queue.includes(address) && queue.length < 8) {
          queue.push(address);
          linkFor.set(address, { raw: link.rawHref, text: link.text });
        }
      }

      // Checked side by side: one slow link no longer holds up the rest.
      const checked = await Promise.all(
        linksToVerify.map((link) => {
          let pending = linkResults.get(link.href);
          if (!pending) {
            pending = checkLink(context, link.href);
            linkResults.set(link.href, pending);
          }
          return pending;
        })
      );

      for (const [i, link] of linksToVerify.entries()) {
        const problem = brokenLinkFinding(link, checked[i] ?? null, page.url(), pageShotId);
        if (!problem) continue;
        metrics.brokenLinks = (metrics.brokenLinks ?? 0) + 1;
        addFinding(problem);
      }

      await recordStep({
        action: "audit_links",
        target: page.url(),
        status: "passed",
        detail: `Checked ${linksToVerify.length} ${linksToVerify.length === 1 ? "link" : "links"}. ${brokenImgs.length} broken ${brokenImgs.length === 1 ? "image" : "images"}.`,
        durationMs: Date.now() - linkCheckStart,
      });

      // Press the entry page's buttons, only where the owner has authorised interaction
      if (metrics.pagesCrawled === 1 && ctx.website.is_authorized && ctx.website.ownership_confirmed) {
        if (await halted()) return "stopped";
        await this.runButtonChecks(page, metrics, addFinding, recordStep, crawlUntil, halted);
      }

      // Run accessibility & responsive checks on entry page
      if (metrics.pagesCrawled === 1) {
        if (await halted()) return "stopped";
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        await this.runAccessibilityCheck(page, metrics, addFinding, recordStep);
        if (await halted()) return "stopped";
        await this.runResponsiveChecks(page, metrics, addFinding, recordStep);
        if (await halted()) return "stopped";
        // Restore desktop viewport
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto(run.target_url, { waitUntil: "domcontentloaded", timeout: 15000 }).catch(() => {});

        // Non-destructive authorized form validation test
        if (ctx.website.is_authorized && ctx.website.ownership_confirmed) {
          await this.runAuthorizedFormAndLoginChecks(
            page,
            ctx.decryptedCreds,
            addFinding,
            recordStep,
            ctx.captureFrame
          );
        }
      }
    }

    return "ok";
  }

  /** Presses each safely named button outside a form and reports the ones that do nothing. */
  private async runButtonChecks(
    page: Page,
    metrics: RunMetrics,
    addFinding: (item: ReturnType<typeof deadClickFinding>) => void,
    recordStep: (params: StepInput) => Promise<string | null>,
    deadline: number,
    halted: () => Promise<boolean>
  ): Promise<void> {
    const start = Date.now();
    const home = page.url();
    // Errors seen again only because the page was reloaded must not be counted twice.
    const reload = async () => {
      const { jsErrors, failedRequests } = metrics;
      await page.goto(home, { waitUntil: "domcontentloaded", timeout: 15000 });
      await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
      Object.assign(metrics, { jsErrors, failedRequests });
    };
    const controls = page.locator("button:visible, [role='button']:visible");
    const skipped = await controls.evaluateAll((els) =>
      els.map(
        (el) =>
          Boolean(el.closest("form")) ||
          el.matches(":disabled, [aria-disabled='true'], [aria-pressed='true'], [aria-selected='true'], [aria-current]")
      )
    );

    let pressed = 0;
    let dead = 0;
    for (const [index, skip] of skipped.entries()) {
      if (pressed >= MAX_BUTTON_CHECKS || Date.now() > deadline || (await halted())) break;
      if (skip) continue;
      try {
        const names = await controls.nth(index).evaluate(controlNames);
        if (!isSafeUnpromptedControl(names)) continue;
        const label = names[0]!.slice(0, 80);
        // Start each press from a fresh page, so an earlier one cannot change the result.
        if (pressed > 0) await reload();
        const effect = await clickAndObserve(page, controls.nth(index));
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
        addFinding(deadClickFinding(label, home, shotId));
      } catch {
        // Covered or removed before it could be pressed: not evidence that it is dead.
      }
    }
    if (pressed > 0) await reload().catch(() => {});
    await recordStep({
      action: "audit_buttons",
      target: home,
      status: dead > 0 ? "failed" : "passed",
      detail: `Pressed ${pressed} ${pressed === 1 ? "button" : "buttons"}. ${dead} did nothing.`,
      durationMs: Date.now() - start,
    });
  }

  private async runAccessibilityCheck(
    page: Page,
    metrics: RunMetrics,
    addFinding: (item: {
      category: string;
      severity: FindingSeverity;
      title: string;
      description: string;
      pageUrl: string;
      selector?: string | null;
      evidence?: Record<string, unknown>;
      screenshotId?: string | null;
    }) => void,
    recordStep: (params: StepInput) => Promise<string | null>
  ): Promise<void> {
    const start = Date.now();
    const a11y = await page.evaluate(() => {
      const issues: Array<{ rule: string; severity: "high" | "medium" | "low"; detail: string; selector?: string }> = [];

      if (!document.documentElement.getAttribute("lang")?.trim()) {
        issues.push({ rule: "html-has-lang", severity: "medium", detail: "Document <html> element lacks a lang attribute.", selector: "html" });
      }
      if (!document.title?.trim()) {
        issues.push({ rule: "document-title", severity: "medium", detail: "Document is missing a non-empty <title> element.", selector: "head > title" });
      }

      const imgsMissingAlt = Array.from(document.querySelectorAll("img")).filter((img) => {
        const alt = img.getAttribute("alt");
        const role = img.getAttribute("role");
        return alt === null && role !== "presentation" && role !== "none";
      });
      if (imgsMissingAlt.length > 0) {
        issues.push({
          rule: "image-alt",
          severity: "high",
          detail: `${imgsMissingAlt.length} image(s) are missing an alt attribute.`,
          selector: `img[src="${imgsMissingAlt[0]!.getAttribute("src") ?? ""}"]`,
        });
      }

      const unlabeledInputs = Array.from(
        document.querySelectorAll("input:not([type='hidden']):not([type='submit']):not([type='button']), select, textarea")
      ).filter((el) => {
        const id = el.getAttribute("id");
        const hasLabelFor = id ? Boolean(document.querySelector(`label[for="${CSS.escape(id)}"]`)) : false;
        const hasWrappingLabel = Boolean(el.closest("label"));
        const hasAria = Boolean(el.getAttribute("aria-label") || el.getAttribute("aria-labelledby"));
        return !hasLabelFor && !hasWrappingLabel && !hasAria;
      });
      if (unlabeledInputs.length > 0) {
        const first = unlabeledInputs[0]!;
        issues.push({
          rule: "form-label",
          severity: "high",
          detail: `${unlabeledInputs.length} form control(s) lack an associated <label> or aria-label.`,
          selector: first.getAttribute("name") ? `[name="${first.getAttribute("name")}"]` : first.tagName.toLowerCase(),
        });
      }

      const headings = Array.from(document.querySelectorAll("h1, h2, h3, h4, h5, h6")).map((h) =>
        Number(h.tagName.slice(1))
      );
      if (headings.length > 0 && !headings.includes(1)) {
        issues.push({ rule: "page-has-h1", severity: "low", detail: "Page has headings but no primary <h1> landmark." });
      }
      for (let i = 1; i < headings.length; i += 1) {
        if (headings[i]! - headings[i - 1]! > 1) {
          issues.push({
            rule: "heading-order",
            severity: "low",
            detail: `Heading hierarchy skipped from h${headings[i - 1]} to h${headings[i]}.`,
          });
          break;
        }
      }

      // Contrast math on sample text elements (inlined without inner named functions for bundler safety)
      let lowContrastCount = 0;
      let lowContrastSample = "";
      const textEls = Array.from(document.querySelectorAll("p, a, span, li, label, button")).slice(0, 60);
      for (const el of textEls) {
        if (!el.textContent?.trim()) continue;
        const style = getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") continue;
        const fgMatch = style.color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
        if (!fgMatch) continue;
        const fgR = Number(fgMatch[1]);
        const fgG = Number(fgMatch[2]);
        const fgB = Number(fgMatch[3]);

        let bgR = 255;
        let bgG = 255;
        let bgB = 255;
        let cur: Element | null = el;
        while (cur) {
          const bgMatch = getComputedStyle(cur).backgroundColor.match(
            /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/
          );
          if (bgMatch) {
            const alpha = bgMatch[4] !== undefined ? Number(bgMatch[4]) : 1;
            if (alpha > 0.1) {
              bgR = Number(bgMatch[1]);
              bgG = Number(bgMatch[2]);
              bgB = Number(bgMatch[3]);
              break;
            }
          }
          cur = cur.parentElement;
        }

        const fgN = [fgR, fgG, fgB].map((v) => {
          const c = v / 255;
          return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
        });
        const bgN = [bgR, bgG, bgB].map((v) => {
          const c = v / 255;
          return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
        });
        const l1 = 0.2126 * fgN[0]! + 0.7152 * fgN[1]! + 0.0722 * fgN[2]!;
        const l2 = 0.2126 * bgN[0]! + 0.7152 * bgN[1]! + 0.0722 * bgN[2]!;
        const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        if (ratio < 4.5) {
          lowContrastCount += 1;
          if (!lowContrastSample) {
            lowContrastSample = `"${el.textContent.trim().slice(0, 40)}" (contrast ${ratio.toFixed(2)}:1)`;
          }
        }
      }
      if (lowContrastCount > 0) {
        issues.push({
          rule: "color-contrast",
          severity: "medium",
          detail: `${lowContrastCount} element(s) fall below WCAG AA 4.5:1 text contrast, e.g. ${lowContrastSample}.`,
        });
      }

      return issues;
    });

    for (const issue of a11y) {
      metrics.a11yIssues = (metrics.a11yIssues ?? 0) + 1;
      addFinding({
        category: "accessibility",
        severity: issue.severity,
        title: `Accessibility (${issue.rule})`,
        description: issue.detail,
        pageUrl: page.url(),
        selector: issue.selector ?? null,
        evidence: issue,
      });
    }

    await recordStep({
      action: "audit_accessibility",
      target: page.url(),
      status: a11y.length > 0 ? "failed" : "passed",
      detail: `WCAG DOM check found ${a11y.length} accessibility issue(s)`,
      durationMs: Date.now() - start,
    });
  }

  private async runResponsiveChecks(
    page: Page,
    metrics: RunMetrics,
    addFinding: (item: {
      category: string;
      severity: FindingSeverity;
      title: string;
      description: string;
      pageUrl: string;
      selector?: string | null;
      evidence?: Record<string, unknown>;
      screenshotId?: string | null;
    }) => void,
    recordStep: (params: StepInput) => Promise<string | null>
  ): Promise<void> {
    const viewports = [
      { label: "Desktop", width: 1440, height: 900 },
      { label: "Tablet", width: 768, height: 1024 },
      { label: "Mobile", width: 390, height: 844 },
    ];

    for (const vp of viewports) {
      const start = Date.now();
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(150);

      const layout = await page.evaluate(() => {
        const doc = document.documentElement;
        const overflowPx = doc.scrollWidth - window.innerWidth;
        const hasViewportMeta = Boolean(document.querySelector('meta[name="viewport"]'));
        return {
          scrollWidth: doc.scrollWidth,
          innerWidth: window.innerWidth,
          overflowPx,
          hasViewportMeta,
        };
      });

      const hasOverflow = layout.overflowPx > 4;
      const missingMeta = vp.label === "Mobile" && !layout.hasViewportMeta;
      const shotId = await recordStep({
        action: "audit_responsive",
        target: `${vp.label} (${vp.width}x${vp.height})`,
        status: hasOverflow || missingMeta ? "failed" : "passed",
        detail: hasOverflow
          ? `Horizontal overflow of ${layout.overflowPx}px detected (${layout.scrollWidth}px > ${layout.innerWidth}px)`
          : `Layout fits within ${vp.width}px viewport`,
        page,
        screenshotLabel: `${vp.label} ${vp.width}x${vp.height}`,
        isFailure: hasOverflow || missingMeta,
        durationMs: Date.now() - start,
      });

      if (hasOverflow) {
        metrics.responsiveIssues = (metrics.responsiveIssues ?? 0) + 1;
        addFinding({
          category: "responsive",
          severity: vp.label === "Mobile" ? "high" : "medium",
          title: `Horizontal overflow on ${vp.label} (${vp.width}px)`,
          description: `Page scrollWidth (${layout.scrollWidth}px) exceeds viewport (${layout.innerWidth}px) by ${layout.overflowPx}px.`,
          pageUrl: page.url(),
          evidence: layout,
          screenshotId: shotId,
        });
      }
      if (missingMeta) {
        metrics.responsiveIssues = (metrics.responsiveIssues ?? 0) + 1;
        addFinding({
          category: "responsive",
          severity: "medium",
          title: "Missing viewport meta tag",
          description: "Document lacks <meta name=\"viewport\"> for mobile scaling.",
          pageUrl: page.url(),
          screenshotId: shotId,
        });
      }
    }
  }

  private async runAuthorizedFormAndLoginChecks(
    page: Page,
    creds: { email?: string; username?: string; password?: string } | null,
    addFinding: (item: {
      category: string;
      severity: FindingSeverity;
      title: string;
      description: string;
      pageUrl: string;
      selector?: string | null;
      evidence?: Record<string, unknown>;
      screenshotId?: string | null;
    }) => void,
    recordStep: (params: StepInput) => Promise<string | null>,
    captureFrame: (page: Page, label: string) => Promise<Frame>
  ): Promise<void> {
    const start = Date.now();
    const emailInput = page.locator("input[type='email'], input[name*='email' i]").first();
    if ((await emailInput.count()) > 0) {
      const aim = await aimAt(page, emailInput);
      await emailInput.fill("invalid-email-format");
      const valid = await emailInput.evaluate((el) => (el as HTMLInputElement).checkValidity());
      await recordStep({
        action: "form_validation",
        target: "Email input validation",
        status: valid ? "failed" : "passed",
        detail: valid
          ? "Email input accepted invalid email format without constraint error"
          : "Email input correctly rejected invalid email format",
        page,
        aim,
        durationMs: Date.now() - start,
      });
      if (valid) {
        addFinding({
          category: "form_validation",
          severity: "medium",
          title: "Email field accepted invalid address format",
          description: "Input did not fail HTML5 checkValidity() on 'invalid-email-format'.",
          pageUrl: page.url(),
        });
      }
    }

    if (creds) await signIn(page, creds, recordStep, captureFrame);
  }

  async captureCompetitorPage(url: string, respectRobotsTxt: boolean): Promise<CompetitorCaptureResult> {
    const ssrf = await validateUrlWithDns(url);
    if (!ssrf.valid) {
      return {
        status: "failed",
        robotsAllowed: false,
        title: "",
        metaDescription: "",
        rawText: "",
        sections: [],
        pricing: [],
        navLinks: [],
        announcements: [],
        techStack: [],
        screenshotBuffer: null,
        screenshotWidth: 1440,
        screenshotHeight: 900,
        errorMessage: ssrf.reason,
      };
    }

    if (respectRobotsTxt) {
      const robots = await checkRobotsTxtAllowed(url);
      if (!robots.allowed) {
        return {
          status: "blocked_by_robots",
          robotsAllowed: false,
          title: "",
          metaDescription: "",
          rawText: "",
          sections: [],
          pricing: [],
          navLinks: [],
          announcements: [],
          techStack: [],
          screenshotBuffer: null,
          screenshotWidth: 1440,
          screenshotHeight: 900,
          errorMessage: robots.reason,
        };
      }
    }

    let browser: Browser | null = null;
    try {
      browser = await launchIsolatedBrowser();
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        userAgent: "SiteIQ-Competitor-Monitor/1.0 (+https://siteiq.local)",
      });
      await installSsrfGuards(context);
      await context.addInitScript(PAGE_NAME_HELPER);

      const page = await context.newPage();
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20000 });
      await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});

      const captcha = await detectCaptchaOrBotChallenge(page);
      if (captcha.detected) {
        return {
          status: "failed",
          robotsAllowed: true,
          title: await page.title(),
          metaDescription: "",
          rawText: "",
          sections: [],
          pricing: [],
          navLinks: [],
          announcements: [],
          techStack: [],
          screenshotBuffer: null,
          screenshotWidth: 1440,
          screenshotHeight: 900,
          errorMessage: `Blocked by ${captcha.provider ?? "CAPTCHA"}; SiteIQ does not bypass anti-bot protections.`,
        };
      }

      const extracted = await page.evaluate(() => {
        const title = document.title ?? "";
        const metaDescription =
          document.querySelector('meta[name="description"]')?.getAttribute("content") ??
          document.querySelector('meta[property="og:description"]')?.getAttribute("content") ??
          "";

        const rawText = (document.body?.innerText ?? "").slice(0, 60000);

        const navLinks = Array.from(document.querySelectorAll("header a, nav a"))
          .map((a) => ({
            text: (a.textContent ?? "").trim(),
            href: a.getAttribute("href") ?? "",
          }))
          .filter((l) => l.text.length > 0)
          .slice(0, 40);

        const sections: Array<{ heading: string; text: string }> = [];
        const headings = Array.from(document.querySelectorAll("h1, h2, h3"));
        for (const h of headings.slice(0, 25)) {
          const heading = (h.textContent ?? "").trim();
          if (!heading) continue;
          const container = h.closest("section, article, main, div");
          const text = (container?.textContent ?? "")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 500);
          sections.push({ heading, text });
        }

        const pricing: Array<{ plan: string; price: string; context: string }> = [];
        const priceRegex = /(\$\s?\d+(?:[.,]\d{1,2})?(?:\s*\/\s*(?:mo|month|yr|year|seat|user))?|€\s?\d+(?:[.,]\d{1,2})?|£\s?\d+(?:[.,]\d{1,2})?)/gi;
        const cards = Array.from(
          document.querySelectorAll("[data-pricing], .pricing-card, .plan, section, article, div")
        );
        const seenPrices = new Set<string>();
        for (const el of cards) {
          if (el.children.length > 14) continue;
          const txt = (el.textContent ?? "").replace(/\s+/g, " ").trim();
          if (!txt || txt.length > 500) continue;
          const matches = txt.match(priceRegex);
          if (!matches) continue;
          const headingEl = el.querySelector("h2, h3, h4, strong");
          const plan = (headingEl?.textContent ?? "Tier").trim().slice(0, 60);
          for (const price of matches) {
            const key = `${plan}|${price}`;
            if (seenPrices.has(key)) continue;
            seenPrices.add(key);
            pricing.push({ plan, price: price.trim(), context: txt.slice(0, 200) });
          }
        }

        const announcements = Array.from(
          document.querySelectorAll("[data-announcement], .announcement, .changelog, .banner, [role='banner']")
        )
          .map((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim())
          .filter((t) => t.length > 8 && t.length < 300)
          .slice(0, 10);

        const html = document.documentElement.innerHTML;
        const techStack: string[] = [];
        if (html.includes("__NEXT_DATA__") || html.includes("/_next/")) techStack.push("Next.js");
        if (html.includes("data-reactroot") || html.includes("__REACT_DEVTOOLS_GLOBAL_HOOK__"))
          techStack.push("React");
        if (html.includes("__NUXT__")) techStack.push("Nuxt.js");
        if (html.includes("ng-version")) techStack.push("Angular");
        if (html.includes("js.stripe.com")) techStack.push("Stripe");
        if (html.includes("googletagmanager.com") || html.includes("gtag("))
          techStack.push("Google Tag Manager / Analytics");
        if (html.includes("cdn.segment.com")) techStack.push("Segment");
        if (html.includes("widget.intercom.io")) techStack.push("Intercom");
        if (html.includes("challenges.cloudflare.com") || html.includes("cloudflareinsights"))
          techStack.push("Cloudflare");
        if (document.querySelector("meta[name='generator']")) {
          const gen = document.querySelector("meta[name='generator']")?.getAttribute("content");
          if (gen) techStack.push(gen);
        }

        return {
          title,
          metaDescription,
          rawText,
          sections,
          pricing,
          navLinks,
          announcements,
          techStack: Array.from(new Set(techStack)),
        };
      });

      const screenshotBuffer = await page.screenshot({ type: "png", fullPage: true });
      return {
        status: "completed",
        robotsAllowed: true,
        ...extracted,
        screenshotBuffer,
        screenshotWidth: 1440,
        screenshotHeight: 900,
      };
    } catch (err) {
      return {
        status: "failed",
        robotsAllowed: true,
        title: "",
        metaDescription: "",
        rawText: "",
        sections: [],
        pricing: [],
        navLinks: [],
        announcements: [],
        techStack: [],
        screenshotBuffer: null,
        screenshotWidth: 1440,
        screenshotHeight: 900,
        errorMessage: err instanceof Error ? err.message : "Failed to capture competitor page",
      };
    } finally {
      if (browser) await browser.close().catch(() => {});
    }
  }
}
