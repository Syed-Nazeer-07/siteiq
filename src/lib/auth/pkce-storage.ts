import type { NextResponse } from "next/server";

export const PKCE_COOKIE_NAME = "siteiq_pkce";

/**
 * Cookie-backed storage implementing Supabase SupportedStorage so PKCE OAuth
 * code verifiers survive across the Google redirect into /auth/callback.
 */
export class CookiePkceStorage {
  readonly isServer = true;
  private store: Record<string, string>;

  constructor(rawCookieValue?: string) {
    if (rawCookieValue) {
      try {
        const parsed = JSON.parse(rawCookieValue) as unknown;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          this.store = { ...(parsed as Record<string, string>) };
          return;
        }
      } catch {
        // Ignore malformed PKCE cookie
      }
    }
    this.store = {};
  }

  getItem(key: string): string | null {
    return this.store[key] ?? null;
  }

  setItem(key: string, value: string): void {
    this.store[key] = value;
  }

  removeItem(key: string): void {
    delete this.store[key];
  }

  applyToResponse(res: NextResponse): void {
    const keys = Object.keys(this.store);
    if (keys.length === 0) {
      res.cookies.delete(PKCE_COOKIE_NAME);
      return;
    }
    res.cookies.set(PKCE_COOKIE_NAME, JSON.stringify(this.store), {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 600,
      secure:
        process.env.NODE_ENV === "production" &&
        (process.env.NEXT_PUBLIC_APP_URL ?? "").startsWith("https://"),
    });
  }
}
