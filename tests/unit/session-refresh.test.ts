import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { expiresSoon, proxy } from "@/proxy";

const token = (secondsFromNow: number) =>
  `h.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + secondsFromNow })).toString("base64url")}.s`;

const request = (path: string, access?: string) =>
  new NextRequest(`http://app.test${path}`, {
    headers: { cookie: [access && `siteiq_session=${access}`, "siteiq_refresh=old"].filter(Boolean).join("; ") },
  });

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://supabase.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  vi.stubEnv("SITEIQ_FORCE_LOCAL_DB", "");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(Response.json({ access_token: "new-access", refresh_token: "new-refresh", expires_in: 3600 }));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("session refresh proxy", () => {
  it("knows when a token needs renewing", () => {
    expect(expiresSoon(token(3600))).toBe(false);
    expect(expiresSoon(token(30))).toBe(true);
    expect(expiresSoon("not-a-token")).toBe(true);
  });

  it("leaves a fresh session alone", async () => {
    await proxy(request("/app", token(3600)));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("saves both new tokens when the access cookie has gone", async () => {
    const res = await proxy(request("/app"));
    expect(res.cookies.get("siteiq_session")?.value).toBe("new-access");
    expect(res.cookies.get("siteiq_refresh")?.value).toBe("new-refresh");
  });

  it("keeps the old cookies when the refresh is refused", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 400 }));
    const res = await proxy(request("/app"));
    expect(res.cookies.getAll()).toHaveLength(0);
  });

  it("writes no cookies on sign-out, which clears them itself", async () => {
    const res = await proxy(request("/api/auth/logout"));
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(res.cookies.getAll()).toHaveLength(0);
  });
});
