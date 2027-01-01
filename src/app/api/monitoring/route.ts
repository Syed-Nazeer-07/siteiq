import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";
import { MIN_MONITOR_MINUTES } from "@/lib/monitoring/schedule";

const CreateMonitorSchema = z.object({
  name: z.string().min(2).max(120),
  websiteId: z.string().optional().nullable(),
  competitorId: z.string().optional().nullable(),
  suiteId: z.string().optional().nullable(),
  checkType: z.enum(["uptime", "ssl", "content", "performance", "competitor", "regression"]),
  frequencyMinutes: z.number().int().min(MIN_MONITOR_MINUTES).max(10080).default(60),
  retryLimit: z.number().int().min(0).max(5).default(2),
  timeoutMs: z.number().int().min(2000).max(30000).default(15000),
  alertOnChange: z.boolean().default(true),
  alertOnFailure: z.boolean().default(true),
});

export async function GET(req: Request) {
  const guard = await requireApiAuth(req, { minRole: "viewer" });
  if (!guard.ok) return guard.response;
  const db = getDb();
  const [configs, events] = await Promise.all([
    db.listMonitoringConfigs(guard.workspaceId),
    db.listMonitoringEvents(guard.workspaceId, undefined, 80),
  ]);
  return NextResponse.json({ configs, events });
}

export async function POST(req: Request) {
  const guard = await requireApiAuth(req, { minRole: "member" });
  if (!guard.ok) return guard.response;

  let body: z.infer<typeof CreateMonitorSchema>;
  try {
    body = CreateMonitorSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid monitoring configuration payload" }, { status: 400 });
  }

  if (!body.websiteId && !body.competitorId) {
    return NextResponse.json(
      { error: "Monitor must reference a websiteId or competitorId." },
      { status: 400 }
    );
  }

  const db = getDb();
  const existingConfigs = await db.listMonitoringConfigs(guard.workspaceId);
  const periodKey = new Date().toISOString().slice(0, 7);
  const quota = await db.getOrCreateQuota(guard.workspaceId, periodKey);
  if (existingConfigs.length >= quota.monitors_limit) {
    return NextResponse.json(
      { error: `Workspace monitor limit (${quota.monitors_limit}) reached.` },
      { status: 429 }
    );
  }

  if (body.websiteId) {
    const w = await db.getWebsite(guard.workspaceId, body.websiteId);
    if (!w) return NextResponse.json({ error: "Website not found" }, { status: 404 });
  }
  if (body.competitorId) {
    const c = await db.getCompetitor(guard.workspaceId, body.competitorId);
    if (!c) return NextResponse.json({ error: "Competitor not found" }, { status: 404 });
  }

  if (body.suiteId) {
    const suite = await db.getTestSuite(guard.workspaceId, body.suiteId);
    if (!suite || suite.website_id !== body.websiteId) {
      return NextResponse.json({ error: "Saved test set not found for this website" }, { status: 404 });
    }
  }

  const config = await db.createMonitoringConfig({
    workspace_id: guard.workspaceId,
    website_id: body.websiteId ?? null,
    competitor_id: body.competitorId ?? null,
    suite_id: body.suiteId ?? null,
    name: body.name,
    check_type: body.checkType,
    frequency_minutes: body.frequencyMinutes,
    retry_limit: body.retryLimit,
    timeout_ms: body.timeoutMs,
    alert_on_change: body.alertOnChange,
    alert_on_failure: body.alertOnFailure,
  });

  await db.createAuditLog({
    workspace_id: guard.workspaceId,
    user_id: guard.auth.user.id,
    action: "monitor.created",
    resource_type: "monitoring_config",
    resource_id: config.id,
  });

  return NextResponse.json({ config }, { status: 201 });
}
