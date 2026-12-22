import { buildExecutiveReportSummary } from "@/lib/ai";
import { getDb, type ReportType } from "@/lib/db";

export interface CompiledReportPayload {
  generatedAt: string;
  aiProvider: string;
  overview: {
    totalRuns: number;
    completedRuns: number;
    failedRuns: number;
    passRatePct: number | null;
    avgHealthScore: number | null;
    totalFindings: number;
    criticalFindings: number;
    highFindings: number;
    mediumFindings: number;
    lowFindings: number;
    monitoringChecks: number;
    uptimePct: number | null;
    competitorChangesCount: number;
  };
  performanceSummary: {
    avgTtfbMs: number | null;
    avgDomContentLoadedMs: number | null;
    avgLoadEventMs: number | null;
  };
  topFindings: Array<{
    id: string;
    severity: string;
    category: string;
    title: string;
    pageUrl: string;
    aiFix: string | null;
  }>;
  accessibilityFindings: Array<{
    id: string;
    severity: string;
    title: string;
    description: string;
    pageUrl: string;
  }>;
  runHistory: Array<{
    id: string;
    targetUrl: string;
    mode: string;
    status: string;
    healthScore: number | null;
    createdAt: string;
  }>;
  competitorChanges: Array<{
    id: string;
    category: string;
    severity: string;
    title: string;
    summary: string;
    detectedAt: string;
  }>;
  screenshots: Array<{
    id: string;
    label: string;
    isFailure: boolean;
    createdAt: string;
  }>;
  recommendedActions: string[];
}

export async function compileAndCreateReport(input: {
  workspaceId: string;
  projectId?: string | null;
  title: string;
  reportType: ReportType;
  periodDays?: number;
  createdBy: string;
}) {
  const db = getDb();
  const periodEnd = new Date();
  const periodStart = new Date(Date.now() - (input.periodDays ?? 30) * 86_400_000);

  const { items: allRuns } = await db.listTestRuns(input.workspaceId, { limit: 100 });
  const runs = allRuns.filter((r) => {
    if (input.projectId && r.project_id !== input.projectId) return false;
    return new Date(r.created_at).getTime() >= periodStart.getTime();
  });

  const allFindings = await db.listFindingsForWorkspace(input.workspaceId, { limit: 300 });
  const runIds = new Set(runs.map((r) => r.id));
  const findings = allFindings.filter((f) => runIds.has(f.run_id));

  const compChanges = await db.listCompetitorChanges(input.workspaceId, undefined, 50);
  const monEvents = await db.listMonitoringEvents(input.workspaceId, undefined, 100);

  const completedRuns = runs.filter((r) => r.status === "completed");
  const failedRuns = runs.filter((r) => r.status === "failed" || r.regression_detected);
  const scores = runs.map((r) => r.health_score).filter((s): s is number => s !== null);
  const avgHealthScore =
    scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;

  const passRatePct =
    runs.length > 0 ? Math.round((completedRuns.length / runs.length) * 100) : null;

  const healthyEvents = monEvents.filter((e) => e.status === "healthy" || e.status === "changed");
  const uptimePct =
    monEvents.length > 0 ? Math.round((healthyEvents.length / monEvents.length) * 1000) / 10 : null;

  const perfRuns = runs.filter((r) => r.metrics_json?.loadEventMs !== undefined);
  const avg = (vals: number[]) =>
    vals.length > 0 ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;

  const topRunIds = runs.slice(0, 5).map((r) => r.id);
  const allTopShots = await db.listScreenshotsForRuns(input.workspaceId, topRunIds);
  const perRunCount = new Map<string, number>();
  const screenshots = allTopShots.filter((s) => {
    const rid = s.run_id ?? "";
    const count = perRunCount.get(rid) ?? 0;
    if (count >= 4) return false;
    perRunCount.set(rid, count + 1);
    return true;
  });

  const criticalFindings = findings.filter((f) => f.severity === "critical").length;
  const highFindings = findings.filter((f) => f.severity === "high").length;
  const mediumFindings = findings.filter((f) => f.severity === "medium").length;
  const lowFindings = findings.filter((f) => f.severity === "low").length;

  const recommendedActions: string[] = [];
  if (criticalFindings > 0) {
    recommendedActions.push(
      `Resolve ${criticalFindings} critical finding(s) immediately (server 5xx / unreachable pages).`
    );
  }
  if (highFindings > 0) {
    recommendedActions.push(
      `Address ${highFindings} high-severity issues (broken links, broken images, JS errors, or mobile overflow).`
    );
  }
  const a11yList = findings.filter((f) => f.category === "accessibility");
  if (a11yList.length > 0) {
    recommendedActions.push(
      `Remediate ${a11yList.length} WCAG accessibility issue(s) (alt attributes, form labels, contrast).`
    );
  }
  if (compChanges.length > 0) {
    recommendedActions.push(
      `Review ${compChanges.length} detected competitor update(s) and align positioning.`
    );
  }
  if (recommendedActions.length === 0) {
    recommendedActions.push("Maintain scheduled checks and expand multi-step user journey test suites.");
  }

  const aiExec = await buildExecutiveReportSummary({
    title: input.title,
    runsCount: runs.length,
    avgHealthScore,
    openCriticalHighCount: criticalFindings + highFindings,
    competitorChanges: compChanges,
    monitoringUptimePct: uptimePct,
  });

  const payload: CompiledReportPayload = {
    generatedAt: new Date().toISOString(),
    aiProvider: aiExec.provider,
    overview: {
      totalRuns: runs.length,
      completedRuns: completedRuns.length,
      failedRuns: failedRuns.length,
      passRatePct,
      avgHealthScore,
      totalFindings: findings.length,
      criticalFindings,
      highFindings,
      mediumFindings,
      lowFindings,
      monitoringChecks: monEvents.length,
      uptimePct,
      competitorChangesCount: compChanges.length,
    },
    performanceSummary: {
      avgTtfbMs: avg(perfRuns.map((r) => r.metrics_json?.ttfbMs ?? 0)),
      avgDomContentLoadedMs: avg(perfRuns.map((r) => r.metrics_json?.domContentLoadedMs ?? 0)),
      avgLoadEventMs: avg(perfRuns.map((r) => r.metrics_json?.loadEventMs ?? 0)),
    },
    topFindings: findings.slice(0, 20).map((f) => ({
      id: f.id,
      severity: f.severity,
      category: f.category,
      title: f.title,
      pageUrl: f.page_url,
      aiFix: f.ai_fix,
    })),
    accessibilityFindings: a11yList.slice(0, 15).map((f) => ({
      id: f.id,
      severity: f.severity,
      title: f.title,
      description: f.description,
      pageUrl: f.page_url,
    })),
    runHistory: runs.slice(0, 25).map((r) => ({
      id: r.id,
      targetUrl: r.target_url,
      mode: r.mode,
      status: r.status,
      healthScore: r.health_score,
      createdAt: r.created_at,
    })),
    competitorChanges: compChanges.slice(0, 15).map((c) => ({
      id: c.id,
      category: c.category,
      severity: c.severity,
      title: c.title,
      summary: c.summary,
      detectedAt: c.detected_at,
    })),
    screenshots: screenshots.map((s) => ({
      id: s.id,
      label: s.label,
      isFailure: s.is_failure,
      createdAt: s.created_at,
    })),
    recommendedActions,
  };

  return db.createReport({
    workspace_id: input.workspaceId,
    project_id: input.projectId ?? null,
    title: input.title,
    report_type: input.reportType,
    period_start: periodStart.toISOString(),
    period_end: periodEnd.toISOString(),
    payload_json: payload as unknown as Record<string, unknown>,
    ai_executive_summary: aiExec.summary,
    created_by: input.createdBy,
  });
}
