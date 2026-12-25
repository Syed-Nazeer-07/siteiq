import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { CookiePkceStorage, PKCE_COOKIE_NAME } from "@/lib/auth/pkce-storage";
import { isSupabaseConfigured } from "@/lib/db";
import { getMissingConfig, SETUP_MESSAGE } from "@/lib/config";

export async function GET(req: Request) {
  if (getMissingConfig().length > 0) {
    return NextResponse.json({ error: SETUP_MESSAGE }, { status: 503 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      {
        configured: false,
        error:
          "Google OAuth requires Supabase Auth configuration (NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, and Google provider enabled in Supabase Dashboard).",
      },
      { status: 501 }
    );
  }

  const url = new URL(req.url);
  const redirectTo = `${url.origin}/auth/callback`;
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
  const { data, error } = await client.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
      queryParams: { access_type: "offline", prompt: "consent" },
    },
  });
  if (error || !data.url) {
    return NextResponse.json(
      { error: error?.message ?? "OAuth initialization failed" },
      { status: 500 }
    );
  }
  const res = NextResponse.json({ configured: true, url: data.url });
  pkceStorage.applyToResponse(res);
  return res;
}
