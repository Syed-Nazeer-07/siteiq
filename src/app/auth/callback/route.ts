import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { CookiePkceStorage, PKCE_COOKIE_NAME } from "@/lib/auth/pkce-storage";
import { setActiveWorkspaceCookie, setSupabaseSessionCookie } from "@/lib/auth/session";
import { getDb, isSupabaseConfigured } from "@/lib/db";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const oauthError = url.searchParams.get("error_description") ?? url.searchParams.get("error");

  if (oauthError) {
    return NextResponse.redirect(
      new URL(`/auth?error=${encodeURIComponent(oauthError)}`, url.origin)
    );
  }

  if (!isSupabaseConfigured() || !code) {
    return NextResponse.redirect(
      new URL("/auth?error=OAuth+callback+requires+valid+code+and+Supabase+configuration", url.origin)
    );
  }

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
    const errRes = NextResponse.redirect(
      new URL(`/auth?error=${encodeURIComponent(error?.message ?? "OAuth failed")}`, url.origin)
    );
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
    }
  }

  const res = NextResponse.redirect(new URL(targetPath, url.origin));
  pkceStorage.applyToResponse(res);
  return res;
}
