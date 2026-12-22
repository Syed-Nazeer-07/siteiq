import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/db";

export async function GET(req: Request) {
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
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, flowType: "pkce" } }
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
  return NextResponse.json({ configured: true, url: data.url });
}
