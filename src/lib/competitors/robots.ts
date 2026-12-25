import { safeFetch } from "@/lib/security/safe-fetch";
import { validateUrlWithDns } from "@/lib/security/url-validator";

export interface RobotsCheckResult {
  allowed: boolean;
  reason?: string;
}

export async function checkRobotsTxtAllowed(targetUrl: string): Promise<RobotsCheckResult> {
  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return { allowed: false, reason: "Invalid URL" };
  }

  const robotsUrl = `${parsed.origin}/robots.txt`;
  const ssrf = await validateUrlWithDns(robotsUrl);
  if (!ssrf.valid) {
    return { allowed: false, reason: ssrf.reason };
  }

  try {
    const res = await safeFetch(robotsUrl, { userAgent: "SiteIQBot/1.0", timeoutMs: 5000 });

    if (res.status < 200 || res.status >= 300) {
      // No robots.txt (404 etc.) -> permitted by standard convention
      return { allowed: true };
    }

    const body = res.body;
    const lines = body.split(/\r?\n/);
    let appliesToUs = false;
    const disallowRules: string[] = [];
    const allowRules: string[] = [];

    for (const rawLine of lines) {
      const line = rawLine.split("#")[0]?.trim() ?? "";
      if (!line) continue;
      const colonIdx = line.indexOf(":");
      if (colonIdx === -1) continue;
      const directive = line.slice(0, colonIdx).trim().toLowerCase();
      const value = line.slice(colonIdx + 1).trim();

      if (directive === "user-agent") {
        const ua = value.toLowerCase();
        appliesToUs = ua === "*" || ua.includes("siteiq");
      } else if (appliesToUs && directive === "disallow" && value) {
        disallowRules.push(value);
      } else if (appliesToUs && directive === "allow" && value) {
        allowRules.push(value);
      }
    }

    const pathWithQuery = parsed.pathname + parsed.search;
    const matchingAllow = allowRules.filter((r) => pathWithQuery.startsWith(r));
    const matchingDisallow = disallowRules.filter((r) => pathWithQuery.startsWith(r));

    if (matchingDisallow.length === 0) return { allowed: true };
    const longestAllow = Math.max(0, ...matchingAllow.map((r) => r.length));
    const longestDisallow = Math.max(0, ...matchingDisallow.map((r) => r.length));

    if (longestDisallow > longestAllow) {
      return {
        allowed: false,
        reason: `Blocked by robots.txt disallow rule for path "${pathWithQuery}"`,
      };
    }

    return { allowed: true };
  } catch {
    return { allowed: true };
  }
}
