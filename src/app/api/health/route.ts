import { NextResponse } from "next/server";
import { getActiveAiProvider } from "@/lib/ai";
import { getDb, isSupabaseConfigured } from "@/lib/db";
import { isEmailConfigured } from "@/lib/monitoring/notifier";
import { getStorageMode } from "@/lib/storage";

export async function GET() {
  const db = getDb();
  const heartbeats = await db.listWorkerHeartbeats();
  const now = Date.now();
  const activeWorkers = heartbeats.filter(
    (w) => now - new Date(w.last_seen_at).getTime() < 20_000
  );

  return NextResponse.json({
    ok: true,
    timestamp: new Date().toISOString(),
    databaseMode: db.mode,
    authMode: isSupabaseConfigured() ? "supabase" : "local",
    storageMode: getStorageMode(),
    aiProvider: getActiveAiProvider(),
    browserProvider: process.env.SITEIQ_BROWSER_PROVIDER ?? "playwright",
    emailConfigured: isEmailConfigured(),
    workerOnline: activeWorkers.length > 0,
    workers: activeWorkers,
  });
}
