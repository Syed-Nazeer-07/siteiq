import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { compareSnapshots } from "@/lib/competitors/diff";
import { getDb } from "@/lib/db";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiAuth(req, { minRole: "viewer" });
  if (!guard.ok) return guard.response;
  const { id } = await context.params;
  const { searchParams } = new URL(req.url);
  const fromId = searchParams.get("from");
  const toId = searchParams.get("to");

  if (!fromId || !toId) {
    return NextResponse.json({ error: "from and to snapshot IDs are required." }, { status: 400 });
  }

  const db = getDb();
  const [fromSnap, toSnap] = await Promise.all([
    db.getWebsiteSnapshot(guard.workspaceId, fromId),
    db.getWebsiteSnapshot(guard.workspaceId, toId),
  ]);

  if (
    !fromSnap ||
    !toSnap ||
    fromSnap.competitor_id !== id ||
    toSnap.competitor_id !== id
  ) {
    return NextResponse.json({ error: "Snapshots not found for competitor" }, { status: 404 });
  }

  const comparison = compareSnapshots(fromSnap, toSnap);
  return NextResponse.json({
    fromSnapshot: fromSnap,
    toSnapshot: toSnap,
    comparison,
  });
}
