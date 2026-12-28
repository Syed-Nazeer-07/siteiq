import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isEmailConfigured } from "@/lib/monitoring/notifier";
import { assertSecureProductionConfig } from "@/lib/security/env";
import { getSystemStatus } from "@/lib/system-status";
import { getMissingConfig } from "@/lib/config";
import { runsInline } from "@/lib/jobs/mode";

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

  return NextResponse.json({
    ok: true,
    timestamp: new Date().toISOString(),
    ...(await getSystemStatus()),
    emailConfigured: isEmailConfigured(),
    productionHardened: secConfig.ok,
    execution: runsInline() ? "inline" : "worker",
    workerOnline: activeWorkers.length > 0,
    workers: activeWorkers,
  });
}
