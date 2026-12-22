import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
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

  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, flowType: "pkce" } }
  );

  const { data, error } = await client.auth.exchangeCodeForSession(code);
  if (error || !data.session || !data.user) {
    return NextResponse.redirect(
      new URL(`/auth?error=${encodeURIComponent(error?.message ?? "OAuth failed")}`, url.origin)
    );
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
    data.session.expires_in ?? 3600
  );

  if (user) {
    const workspaces = await db.listWorkspacesForUser(user.id);
    if (workspaces[0]) {
      await setActiveWorkspaceCookie(workspaces[0].id);
      return NextResponse.redirect(new URL("/app", url.origin));
    }
  }

  return NextResponse.redirect(new URL("/onboarding", url.origin));
}
