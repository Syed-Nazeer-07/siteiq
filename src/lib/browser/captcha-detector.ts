import type { Page } from "playwright";

export interface CaptchaDetectionResult {
  detected: boolean;
  provider?: string;
  evidence?: string;
}

export async function detectCaptchaOrBotChallenge(page: Page): Promise<CaptchaDetectionResult> {
  try {
    const result = await page.evaluate(() => {
      const html = document.documentElement?.innerHTML?.toLowerCase() ?? "";
      const title = (document.title ?? "").toLowerCase();
      const frames = Array.from(document.querySelectorAll("iframe")).map((f) =>
        (f.getAttribute("src") ?? "").toLowerCase()
      );

      if (
        frames.some((s) => s.includes("recaptcha") || s.includes("google.com/recaptcha")) ||
        document.querySelector(".g-recaptcha, #recaptcha")
      ) {
        return { detected: true, provider: "reCAPTCHA", evidence: "reCAPTCHA widget or iframe detected" };
      }

      if (
        frames.some((s) => s.includes("hcaptcha.com")) ||
        document.querySelector(".h-captcha, [data-hcaptcha-sitekey]")
      ) {
        return { detected: true, provider: "hCaptcha", evidence: "hCaptcha challenge widget detected" };
      }

      if (
        frames.some((s) => s.includes("challenges.cloudflare.com") || s.includes("turnstile")) ||
        document.querySelector(".cf-turnstile") ||
        title.includes("just a moment") ||
        html.includes("cf-browser-verification")
      ) {
        return {
          detected: true,
          provider: "Cloudflare Turnstile / Challenge",
          evidence: "Cloudflare human verification challenge detected",
        };
      }

      return { detected: false };
    });

    return result;
  } catch {
    return { detected: false };
  }
}
