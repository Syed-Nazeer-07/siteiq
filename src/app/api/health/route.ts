import { isGoogleSignInEnabled } from "@/lib/auth/providers";
import { NextResponse } from "next/server";
import { getActiveAiProvider } from "@/lib/ai";
import { getDb, isSupabaseConfigured } from "@/lib/db";
import { isEmailConfigured } from "@/lib/monitoring/notifier";
import {
  assertSecureProductionConfig,
  isWeakOrPlaceholderSecret,
} from "@/lib/security/env";
import { getRateLimiterBackend } from "@/lib/security/rate-limit";
import { getStorageMode } from "@/lib/storage";
import { getMissingConfig } from "@/lib/config";
import { runsInline } from "@/lib/jobs/drain";

export async function GET() {
  const missing = getMissingConfig();
  if (missing.length > 0) {
    return NextResponse.json({ ok: false, missingSettings: missing }, { status: 503 });
  }
  const db = getDb();
  const heartbeats = await db.listWorkerHeartbeats();
  const now = Date.now();
  const activeWorkers = heartbeats.filter(
    (w) => now - new Date(w.last_seen_at).getTime() < 20_000
  );
  const secConfig = assertSecureProductionConfig();
  const secretsPresent =
    !isWeakOrPlaceholderSecret(process.env.SESSION_SECRET) &&
    !isWeakOrPlaceholderSecret(process.env.CREDENTIALS_ENCRYPTION_KEY);

  return NextResponse.json({
    ok: true,
    timestamp: new Date().toISOString(),
    databaseMode: db.mode,
    authMode: isSupabaseConfigured() ? "supabase" : "local",
    storageMode: getStorageMode(),
    rateLimiterBackend: getRateLimiterBackend(),
    aiProvider: getActiveAiProvider(),
    browserProvider: process.env.SITEIQ_BROWSER_PROVIDER ?? "playwright",
    emailConfigured: isEmailConfigured(),
    googleOAuthEnabled: await isGoogleSignInEnabled(),
    secureSecretsConfigured: secretsPresent,
    productionHardened: secConfig.ok,
    execution: runsInline() ? "inline" : "worker",
    workerOnline: activeWorkers.length > 0,
    workers: activeWorkers,
  });
}
