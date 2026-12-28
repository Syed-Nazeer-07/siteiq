import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { slugifyWorkspaceName } from "@/lib/auth/crypto";
import { CookiePkceStorage, PKCE_COOKIE_NAME } from "@/lib/auth/pkce-storage";
import { setActiveWorkspaceCookie, setSupabaseSessionCookie } from "@/lib/auth/session";
import { getDb, isSupabaseConfigured } from "@/lib/db";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  // Error codes only: text from the address bar is never shown on the sign-in page.
  const fail = (reason: "cancelled" | "failed") =>
    NextResponse.redirect(new URL(`/auth?error=${reason}`, url.origin));
  const oauthError = url.searchParams.get("error");

  if (oauthError) return fail(oauthError === "access_denied" ? "cancelled" : "failed");
  if (!isSupabaseConfigured() || !code) return fail("failed");

  const cookieStore = await cookies();
  const pkceStorage = new CookiePkceStorage(cookieStore.get(PKCE_COOKIE_NAME)?.value);

  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: false,
        flowType: "pkce",
        storage: pkceStorage,
      },
    }
  );

  const { data, error } = await client.auth.exchangeCodeForSession(code);
  if (error || !data.session || !data.user) {
    console.error("[auth] OAuth code exchange failed:", error?.message);
    const errRes = fail("failed");
    pkceStorage.applyToResponse(errRes);
    return errRes;
  }

  const db = getDb();
  let user = await db.getUserById(data.user.id);
  if (!user && data.user.email) {
    user = await db.createUser({
      id: data.user.id,
      email: data.user.email,
      name:
        (data.user.user_metadata?.full_name as string | undefined) ||
        (data.user.user_metadata?.name as string | undefined) ||
        data.user.email.split("@")[0] ||
        "User",
      password_hash: null,
      auth_provider: "google",
    });
  }

  // Email sign-ups are not verified, so someone else may have registered this address first.
  // Google proves who owns it: retire that password and end every other session.
  if (user && user.auth_provider !== "google") {
    const auth = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`;
    const headers = {
      apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      Authorization: `Bearer ${data.session.access_token}`,
      "Content-Type": "application/json",
    };
    const retired = await fetch(`${auth}/user`, {
      method: "PUT",
      headers,
      body: JSON.stringify({ password: randomBytes(32).toString("base64url") }),
    });
    if (!retired.ok) return fail("failed");
    await fetch(`${auth}/logout?scope=others`, { method: "POST", headers }).catch(() => {});
    await db.updateUser(user.id, { auth_provider: "google" });
  }

  await setSupabaseSessionCookie(
    data.session.access_token,
    data.session.expires_in ?? 3600,
    data.session.refresh_token
  );

  let targetPath = "/onboarding";
  if (user) {
    const workspaces = await db.listWorkspacesForUser(user.id);
    if (workspaces[0]) {
      await setActiveWorkspaceCookie(workspaces[0].id);
      targetPath = "/app";
    } else {
      const name = `${user.name.trim().split(/\s+/)[0]}'s workspace`;
      const workspace = await db.createWorkspace({ name, slug: slugifyWorkspaceName(name), owner_id: user.id });
      await setActiveWorkspaceCookie(workspace.id);
      targetPath = "/app/testing";
    }
  }

  const res = NextResponse.redirect(new URL(targetPath, url.origin));
  pkceStorage.applyToResponse(res);
  return res;
}
