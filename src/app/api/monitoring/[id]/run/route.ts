import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";
import { runMonitoringCheck } from "@/lib/monitoring/checker";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiAuth(req, { minRole: "member" });
  if (!guard.ok) return guard.response;
  const { id } = await context.params;

  const db = getDb();
  const cfg = await db.getMonitoringConfig(guard.workspaceId, id);
  if (!cfg) return NextResponse.json({ error: "Monitor not found" }, { status: 404 });

  const event = await runMonitoringCheck(cfg);
  const updatedConfig = await db.getMonitoringConfig(guard.workspaceId, id);
  return NextResponse.json({ event, config: updatedConfig });
}
