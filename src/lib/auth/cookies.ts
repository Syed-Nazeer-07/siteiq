/** Cookie names and options shared by the server session code and the proxy. */
export const SESSION_COOKIE_NAME = "siteiq_session";
export const REFRESH_COOKIE_NAME = "siteiq_refresh";
export const WORKSPACE_COOKIE_NAME = "siteiq_workspace";
export const SESSION_TTL_DAYS = 14;

export function authCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: maxAgeSeconds,
    secure:
      process.env.NODE_ENV === "production" && (process.env.NEXT_PUBLIC_APP_URL ?? "").startsWith("https://"),
  };
}
