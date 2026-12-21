import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiAuth(req, { minRole: "member" });
  if (!guard.ok) return guard.response;
  const { id } = await context.params;
  const ok = await getDb().deleteTestSuite(guard.workspaceId, id);
  if (!ok) return NextResponse.json({ error: "Test suite not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
