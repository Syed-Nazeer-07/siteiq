import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";
import { compileAndCreateReport } from "@/lib/reports/compiler";

const CreateReportSchema = z.object({
  title: z.string().min(2).max(150),
  reportType: z.enum(["health", "competitor", "executive", "regression"]).default("executive"),
  projectId: z.string().optional().nullable(),
  periodDays: z.number().int().min(1).max(365).default(30),
});

export async function GET(req: Request) {
  const guard = await requireApiAuth(req, { minRole: "viewer" });
  if (!guard.ok) return guard.response;
  const reports = await getDb().listReports(guard.workspaceId);
  return NextResponse.json({ reports });
}

export async function POST(req: Request) {
  const guard = await requireApiAuth(req, { minRole: "member" });
  if (!guard.ok) return guard.response;

  let body: z.infer<typeof CreateReportSchema>;
  try {
    body = CreateReportSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid report generation payload" }, { status: 400 });
  }

  const db = getDb();
  const periodKey = new Date().toISOString().slice(0, 7);
  const quota = await db.getOrCreateQuota(guard.workspaceId, periodKey);
  if (quota.reports_used >= quota.reports_limit) {
    return NextResponse.json(
      { error: `Monthly report quota (${quota.reports_limit}) exceeded.` },
      { status: 429 }
    );
  }

  if (body.projectId && !(await db.getProject(guard.workspaceId, body.projectId))) {
    return NextResponse.json({ error: "Project not found in workspace" }, { status: 404 });
  }

  const report = await compileAndCreateReport({
    workspaceId: guard.workspaceId,
    projectId: body.projectId ?? null,
    title: body.title,
    reportType: body.reportType,
    periodDays: body.periodDays,
    createdBy: guard.auth.user.id,
  });

  await db.incrementQuotaUsage(guard.workspaceId, periodKey, "reports_used");
  await db.createAuditLog({
    workspace_id: guard.workspaceId,
    user_id: guard.auth.user.id,
    action: "report.generated",
    resource_type: "report",
    resource_id: report.id,
  });

  return NextResponse.json({ report }, { status: 201 });
}
