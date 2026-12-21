import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiAuth(req, { minRole: "viewer" });
  if (!guard.ok) return guard.response;
  const { id } = await context.params;

  const db = getDb();
  const competitor = await db.getCompetitor(guard.workspaceId, id);
  if (!competitor) return NextResponse.json({ error: "Competitor not found" }, { status: 404 });

  const [snapshots, changes] = await Promise.all([
    db.listWebsiteSnapshots(guard.workspaceId, competitor.id),
    db.listCompetitorChanges(guard.workspaceId, competitor.id, 50),
  ]);

  return NextResponse.json({ competitor, snapshots, changes });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiAuth(req, { minRole: "admin" });
  if (!guard.ok) return guard.response;
  const { id } = await context.params;
  const ok = await getDb().deleteCompetitor(guard.workspaceId, id);
  if (!ok) return NextResponse.json({ error: "Competitor not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
