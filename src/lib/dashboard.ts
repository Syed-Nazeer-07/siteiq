import { getDb } from "@/lib/db";

export async function getWorkspaceDashboardData(wsId: string) {
  const db = getDb();
  const [
    projects,
    websites,
    runsRes,
    findings,
    competitors,
    changes,
    monitors,
    events,
    notifications,
    reports,
  ] = await Promise.all([
    db.listProjects(wsId),
    db.listWebsites(wsId),
    db.listTestRuns(wsId, { limit: 50 }),
    db.listFindingsForWorkspace(wsId, { limit: 300 }),
    db.listCompetitors(wsId),
    db.listCompetitorChanges(wsId, undefined, 10),
    db.listMonitoringConfigs(wsId),
    db.listMonitoringEvents(wsId, undefined, 30),
    db.listNotifications(wsId, { unreadOnly: true, limit: 20 }),
    db.listReports(wsId),
  ]);

  const scoredRuns = runsRes.items.filter((r) => r.health_score !== null);
  const avgHealthScore =
    scoredRuns.length > 0
      ? Math.round(scoredRuns.reduce((s, r) => s + (r.health_score ?? 0), 0) / scoredRuns.length)
      : null;

  const rank = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
  // Older runs of the same website repeat what the newest one found, or what has since been fixed.
  const latest = new Set(
    websites.map((w) => runsRes.items.find((r) => r.website_id === w.id && r.status === "completed")?.id)
  );
  const openFindings = findings.filter((f) => f.status === "open" && latest.has(f.run_id)).sort((a, b) => rank[a.severity] - rank[b.severity]);
  const healthyEvents = events.filter((e) => e.status === "healthy" || e.status === "changed");
  const uptimePct =
    events.length > 0 ? Math.round((healthyEvents.length / events.length) * 1000) / 10 : null;

  return {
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
    },
    // Name and address only: stored test sign-ins never leave the server.
    websites: websites.map(({ id, name, url }) => ({
      id,
      name,
      url,
      lastRun: runsRes.items.find((r) => r.website_id === id) ?? null,
    })),
    recentRuns: runsRes.items.slice(0, 6),
    recentFindings: openFindings.slice(0, 8),
    recentCompetitorChanges: changes.slice(0, 6),
    monitors: monitors.slice(0, 6),
  };
}
