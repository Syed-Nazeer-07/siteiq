import { NextResponse } from "next/server";
import { z } from "zod";
import { normalizeInputUrl, runQuickCheck } from "@/lib/quick-check";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { validateUrlSyntax } from "@/lib/security/url-validator";

export const maxDuration = 60;

const Body = z.object({ url: z.string().min(3).max(2000) });

/** Public, account-free check of a single page. */
export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const limit = await checkRateLimit(`quick:${ip}`, 8, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Too many checks. Try again in ${limit.retryAfterSeconds} seconds.` },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
    );
  }

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a website address, such as example.com." }, { status: 400 });
  }

  const check = validateUrlSyntax(normalizeInputUrl(parsed.data.url));
  if (!check.valid || !check.normalizedUrl || !check.hostname?.includes(".")) {
    return NextResponse.json(
      { error: "That is not a public website address. Try something like example.com." },
      { status: 400 }
    );
  }

  try {
    return NextResponse.json(await runQuickCheck(check.normalizedUrl));
  } catch {
    return NextResponse.json(
      { error: `Could not reach ${check.hostname}. Check the spelling and that the site is online.` },
      { status: 502 }
    );
  }
}
