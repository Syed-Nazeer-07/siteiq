import { isSupabaseConfigured } from "@/lib/db";

let cached: { google: boolean; at: number } | null = null;
const TTL_MS = 5 * 60_000;

/**
 * Whether Google sign-in is actually switched on in the Supabase project.
 * Having Supabase keys is not enough, and a button that leads to an error page
 * is worse than no button.
 */
export async function isGoogleSignInEnabled(): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  if (cached && Date.now() - cached.at < TTL_MS) return cached.google;
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! },
      signal: AbortSignal.timeout(2500),
      cache: "no-store",
    });
    if (!res.ok) return false;
    const settings = (await res.json()) as { external?: { google?: boolean } };
    cached = { google: Boolean(settings.external?.google), at: Date.now() };
    return cached.google;
  } catch {
    return false;
  }
}
