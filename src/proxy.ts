import { NextResponse, type NextRequest } from "next/server";
import {
  REFRESH_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  SESSION_TTL_DAYS,
  authCookieOptions,
} from "@/lib/auth/cookies";

/** True when the access token is missing its expiry or has under a minute left. */
export function expiresSoon(token: string, now = Date.now()): boolean {
  try {
    const part = token.split(".")[1] ?? "";
    const payload = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/"))) as { exp?: number };
    return !payload.exp || payload.exp * 1000 - now < 60_000;
  } catch {
    return true;
  }
}

/**
 * Renews an expired Supabase session before the request is handled. Refresh
 * tokens are single use, and a Server Component cannot save the new one, so this
 * has to happen here or people are signed out after an hour.
 */
export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const refreshToken = request.cookies.get(REFRESH_COOKIE_NAME)?.value;
  if (!url || !key || !refreshToken || process.env.SITEIQ_FORCE_LOCAL_DB === "1") return NextResponse.next();

  const accessToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (accessToken && !expiresSoon(accessToken)) return NextResponse.next();

  try {
    const res = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
      signal: AbortSignal.timeout(5000),
    });
    // A refused token is left in place: a parallel request may just have replaced it.
    if (!res.ok) return NextResponse.next();
    const data = (await res.json()) as { access_token: string; refresh_token: string; expires_in?: number };

    // Set on the request so this render sees the new session, and on the response so the browser keeps it.
    request.cookies.set(SESSION_COOKIE_NAME, data.access_token);
    request.cookies.set(REFRESH_COOKIE_NAME, data.refresh_token);
    // Sign-out needs the fresh token to revoke it, but must be the only one writing cookies.
    if (request.nextUrl.pathname === "/api/auth/logout") return NextResponse.next({ request });
    const response = NextResponse.next({ request });
    response.cookies.set(SESSION_COOKIE_NAME, data.access_token, authCookieOptions(data.expires_in ?? 3600));
    response.cookies.set(REFRESH_COOKIE_NAME, data.refresh_token, authCookieOptions(SESSION_TTL_DAYS * 86_400));
    return response;
  } catch {
    return NextResponse.next();
  }
}

export const config = {
  matcher: ["/", "/auth", "/onboarding", "/app/:path*", "/api/((?!quick-check|health|cron|auth/login|auth/signup|auth/reset|auth/oauth).*)"],
};
