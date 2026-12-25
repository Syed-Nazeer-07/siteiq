import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";
import { runMonitoringCheck } from "@/lib/monitoring/checker";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { kickQueue } from "@/lib/jobs/kick";

export const maxDuration = 300;

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiAuth(req, { minRole: "member" });
  if (!guard.ok) return guard.response;
  const { id } = await context.params;

  const rl = await checkRateLimit(`monitor-run:${guard.workspaceId}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Rate limit exceeded. Retry after ${rl.retryAfterSeconds}s.` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const db = getDb();
  const cfg = await db.getMonitoringConfig(guard.workspaceId, id);
  if (!cfg) return NextResponse.json({ error: "Monitor not found" }, { status: 404 });

  const event = await runMonitoringCheck(cfg);
  const updatedConfig = await db.getMonitoringConfig(guard.workspaceId, id);
  kickQueue();
  return NextResponse.json({ event, config: updatedConfig });
}
