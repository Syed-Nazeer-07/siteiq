import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";

export async function GET(req: Request) {
  const guard = await requireApiAuth(req, { minRole: "viewer" });
  if (!guard.ok) return guard.response;

  const db = getDb();
  const wsId = guard.workspaceId;
  const [projects, websites, runsRes, findings, competitors, changes, monitors, events, notifications, reports, heartbeats] =
    await Promise.all([
      db.listProjects(wsId),
      db.listWebsites(wsId),
      db.listTestRuns(wsId, { limit: 15 }),
      db.listFindingsForWorkspace(wsId, { limit: 50 }),
      db.listCompetitors(wsId),
      db.listCompetitorChanges(wsId, undefined, 10),
      db.listMonitoringConfigs(wsId),
      db.listMonitoringEvents(wsId, undefined, 30),
      db.listNotifications(wsId, { unreadOnly: true, limit: 20 }),
      db.listReports(wsId),
      db.listWorkerHeartbeats(),
    ]);

  const now = Date.now();
  const workerOnline = heartbeats.some(
    (h) => now - new Date(h.last_seen_at).getTime() < 20_000
  );

  const scoredRuns = runsRes.items.filter((r) => r.health_score !== null);
  const avgHealthScore =
    scoredRuns.length > 0
      ? Math.round(scoredRuns.reduce((s, r) => s + (r.health_score ?? 0), 0) / scoredRuns.length)
      : null;

  const openFindings = findings.filter((f) => f.status === "open");
  const healthyEvents = events.filter((e) => e.status === "healthy" || e.status === "changed");
  const uptimePct =
    events.length > 0 ? Math.round((healthyEvents.length / events.length) * 1000) / 10 : null;

  return NextResponse.json({
    stats: {
      projectsCount: projects.length,
      websitesCount: websites.length,
      totalRuns: runsRes.total,
      avgHealthScore,
      openFindingsCount: openFindings.length,
      criticalFindingsCount: openFindings.filter(
        (f) => f.severity === "critical" || f.severity === "high"
      ).length,
      competitorsCount: competitors.length,
      monitorsCount: monitors.length,
      uptimePct,
      unreadNotifications: notifications.length,
      reportsCount: reports.length,
      workerOnline,
    },
    recentRuns: runsRes.items.slice(0, 8),
    recentFindings: openFindings.slice(0, 8),
    recentCompetitorChanges: changes.slice(0, 6),
    monitors: monitors.slice(0, 6),
  });
}
