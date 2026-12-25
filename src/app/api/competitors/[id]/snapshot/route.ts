import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { triggerCompetitorSnapshotNow } from "@/lib/competitors/queue";
import { getDb } from "@/lib/db";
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

  const rl = await checkRateLimit(`snap:${guard.workspaceId}`, 25, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Rate limit exceeded. Retry after ${rl.retryAfterSeconds}s.` },
      {
        status: 429,
        headers: {
          "Retry-After": String(rl.retryAfterSeconds),
          "X-RateLimit-Remaining": "0",
        },
      }
    );
  }

  const db = getDb();
  const competitor = await db.getCompetitor(guard.workspaceId, id);
  if (!competitor) return NextResponse.json({ error: "Competitor not found" }, { status: 404 });

  const periodKey = new Date().toISOString().slice(0, 7);
  const quota = await db.getOrCreateQuota(guard.workspaceId, periodKey);
  if (quota.snapshots_used >= quota.snapshots_limit) {
    return NextResponse.json(
      { error: `Monthly snapshot quota (${quota.snapshots_limit}) exceeded.` },
      { status: 429 }
    );
  }

  const snapshot = await triggerCompetitorSnapshotNow(competitor);
  await db.incrementQuotaUsage(guard.workspaceId, periodKey, "snapshots_used");
  await db.createAuditLog({
    workspace_id: guard.workspaceId,
    user_id: guard.auth.user.id,
    action: "competitor.snapshot_queued",
    resource_type: "website_snapshot",
    resource_id: snapshot.id,
  });

  kickQueue();
  return NextResponse.json({ snapshot }, { status: 201 });
}
