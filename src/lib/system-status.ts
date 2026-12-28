import { getActiveAiProvider } from "@/lib/ai";
import { isGoogleSignInEnabled } from "@/lib/auth/providers";
import { getDb, isSupabaseConfigured } from "@/lib/db";
import { isWeakOrPlaceholderSecret } from "@/lib/security/env";
import { getRateLimiterBackend } from "@/lib/security/rate-limit";
import { getStorageMode } from "@/lib/storage";

/** Which services this deployment is using. Shown in settings and by /api/health. */
export async function getSystemStatus() {
  return {
    databaseMode: getDb().mode,
    authMode: isSupabaseConfigured() ? "supabase" : "local",
    storageMode: getStorageMode(),
    rateLimiterBackend: getRateLimiterBackend(),
    aiProvider: getActiveAiProvider(),
    browserProvider: process.env.SITEIQ_BROWSER_PROVIDER ?? "playwright",
    googleOAuthEnabled: await isGoogleSignInEnabled(),
    secureSecretsConfigured:
      !isWeakOrPlaceholderSecret(process.env.SESSION_SECRET) &&
      !isWeakOrPlaceholderSecret(process.env.CREDENTIALS_ENCRYPTION_KEY),
  };
}
