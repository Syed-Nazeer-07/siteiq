import type {
  BrowserExecutionProvider,
  BrowserExecutionResult,
  BrowserTestExecutionInput,
  CompetitorCaptureResult,
} from "./provider";

/**
 * TinyFish Browser Automation Adapter (Evaluation & Provider Interface)
 *
 * Evaluation Notes (documented in README.md):
 * - TinyFish provides cloud-managed agentic web automation sessions via API.
 * - Advantages: Managed residential/cloud browsers without local Chromium footprint.
 * - Limitations for SiteIQ:
 *   1. Paid per-minute / per-action cloud billing (no guaranteed unlimited free tier for continuous monitoring).
 *   2. Limited low-level CDP/network interception hooks for fine-grained JS console error capture,
 *      TLS/performance timing extraction, and deterministic WCAG DOM contrast evaluation compared to Playwright.
 * - Verdict: Playwright is the default primary provider for deterministic, cost-free testing,
 *   while TinyFish remains selectable behind BrowserExecutionProvider when TINYFISH_API_KEY is supplied.
 */
export class TinyFishBrowserProvider implements BrowserExecutionProvider {
  readonly name = "tinyfish";

  async executeTestRun(input: BrowserTestExecutionInput): Promise<BrowserExecutionResult> {
    const apiKey = process.env.TINYFISH_API_KEY;
    if (!apiKey) {
      throw new Error(
        `TinyFish provider requested for run ${input.run.id}, but TINYFISH_API_KEY is not configured. Use the default Playwright provider or set TINYFISH_API_KEY.`
      );
    }

    throw new Error(
      "TinyFish remote run orchestration is disabled in local-first mode to prevent accidental external API billing. Switch SITEIQ_BROWSER_PROVIDER=playwright."
    );
  }

  async captureCompetitorPage(): Promise<CompetitorCaptureResult> {
    if (!process.env.TINYFISH_API_KEY) {
      throw new Error(
        "TINYFISH_API_KEY is not configured. Use the default Playwright provider."
      );
    }
    throw new Error("TinyFish snapshot capture is disabled without explicit cloud opt-in.");
  }
}
