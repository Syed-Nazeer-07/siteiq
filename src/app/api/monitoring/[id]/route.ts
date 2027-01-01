import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";
import { MIN_MONITOR_MINUTES } from "@/lib/monitoring/schedule";

const PatchMonitorSchema = z.object({
  enabled: z.boolean().optional(),
  frequencyMinutes: z.number().int().min(MIN_MONITOR_MINUTES).max(10080).optional(),
  alertOnChange: z.boolean().optional(),
  alertOnFailure: z.boolean().optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiAuth(req, { minRole: "member" });
  if (!guard.ok) return guard.response;
  const { id } = await context.params;

  let body: z.infer<typeof PatchMonitorSchema>;
  try {
    body = PatchMonitorSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid update payload" }, { status: 400 });
  }

  const updated = await getDb().updateMonitoringConfig(guard.workspaceId, id, {
    enabled: body.enabled,
    frequency_minutes: body.frequencyMinutes,
    alert_on_change: body.alertOnChange,
    alert_on_failure: body.alertOnFailure,
  });
  if (!updated) return NextResponse.json({ error: "Monitor not found" }, { status: 404 });
  return NextResponse.json({ config: updated });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiAuth(req, { minRole: "admin" });
  if (!guard.ok) return guard.response;
  const { id } = await context.params;
  const ok = await getDb().deleteMonitoringConfig(guard.workspaceId, id);
  if (!ok) return NextResponse.json({ error: "Monitor not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
