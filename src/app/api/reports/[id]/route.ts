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
  const report = await getDb().getReport(guard.workspaceId, id);
  if (!report) return NextResponse.json({ error: "Report not found" }, { status: 404 });
  return NextResponse.json({ report });
}
