import { getDb, type FindingRecord, type TestRunRecord, type WebsiteRecord } from "@/lib/db";
import { pagesSeen } from "@/lib/run-pages";

const RANK = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };

/** The newest finished test of each website, for as many websites as get a picture. */
const latestFinished = (websites: WebsiteRecord[], runs: TestRunRecord[]) =>
  websites.slice(0, 12).map((w) => runs.find((r) => r.website_id === w.id && r.status === "completed"));

/** Older runs of the same website repeat what the newest one found, or what has since been fixed. */
const openIn = (websites: WebsiteRecord[], runs: TestRunRecord[], findings: FindingRecord[]) => {
  const latest = new Set(websites.map((w) => runs.find((r) => r.website_id === w.id && r.status === "completed")?.id));
  return findings.filter((f) => f.status === "open" && latest.has(f.run_id)).sort((a, b) => RANK[a.severity] - RANK[b.severity]);
};

const pagesByRun = async (wsId: string, runIds: string[]) =>
  new Map(await Promise.all(runIds.map(async (id) => [id, pagesSeen(await getDb().listExecutionSteps(wsId, id))] as const)));

const ids = (runs: Array<TestRunRecord | undefined>) => runs.flatMap((r) => (r ? [r.id] : []));

/** What each website card shows: a picture and an issue count from its newest finished test. */
export async function getWebsiteSummaries(wsId: string, websites: WebsiteRecord[]) {
  const db = getDb();
  const [{ items: runs }, findings] = await Promise.all([
    db.listTestRuns(wsId, { limit: 50 }),
    db.listFindingsForWorkspace(wsId, { limit: 300 }),
  ]);
  const finished = ids(latestFinished(websites, runs));
  const pages = await pagesByRun(wsId, finished);
  const open = openIn(websites, runs, findings);
  return Object.fromEntries(
    websites.flatMap((w) => {
      const runId = runs.find((r) => r.website_id === w.id && r.status === "completed")?.id;
      const seen = runId ? pages.get(runId) : undefined;
      if (!runId || !seen) return [];
      const issues = new Set(open.filter((f) => f.run_id === runId).map((f) => `${f.title}|${f.description}`)).size;
      return [[w.id, { cover: seen.pages[0]?.screenshotId ?? null, issues, runId }]];
    })
  );
}

export async function getWorkspaceDashboardData(wsId: string) {
  const db = getDb();
  const websitesQuery = db.listWebsites(wsId);
  const runsQuery = db.listTestRuns(wsId, { limit: 50 });
  // Screenshots for the newest finished test of each website and for the last few tests.
  // Started as soon as the runs are known, not after every other query has returned.
  const pagesQuery = Promise.all([websitesQuery, runsQuery]).then(([websites, { items }]) =>
    pagesByRun(wsId, [...new Set([...ids(latestFinished(websites, items)), ...items.slice(0, 3).map((r) => r.id)])])
  );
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
    pages,
  ] = await Promise.all([
    db.listProjects(wsId),
    websitesQuery,
    runsQuery,
    db.listFindingsForWorkspace(wsId, { limit: 300 }),
    db.listCompetitors(wsId),
    db.listCompetitorChanges(wsId, undefined, 10),
    db.listMonitoringConfigs(wsId),
    db.listMonitoringEvents(wsId, undefined, 30),
    db.listNotifications(wsId, { unreadOnly: true, limit: 20 }),
    db.listReports(wsId),
    pagesQuery,
  ]);

  const scoredRuns = runsRes.items.filter((r) => r.health_score !== null);
  const avgHealthScore =
    scoredRuns.length > 0
      ? Math.round(scoredRuns.reduce((s, r) => s + (r.health_score ?? 0), 0) / scoredRuns.length)
      : null;

  const openFindings = openIn(websites, runsRes.items, findings);
  const finished = latestFinished(websites, runsRes.items);

  const report = (websiteId: string) => {
    const run = finished.find((r) => r?.website_id === websiteId);
    if (!run) return null;
    const seen = pages.get(run.id)!;
    return {
      runId: run.id,
      finishedAt: run.completed_at,
      seconds:
        run.started_at && run.completed_at
          ? Math.round((Date.parse(run.completed_at) - Date.parse(run.started_at)) / 1000)
          : null,
      metrics: run.metrics_json,
      pages: seen.pages,
      screenshots: seen.screenshots,
      findings: openFindings.filter((f) => f.run_id === run.id),
    };
  };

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
      report: report(id),
    })),
    recentRuns: runsRes.items.slice(0, 3).map((run) => ({ ...run, cover: pages.get(run.id)?.pages[0]?.screenshotId ?? null })),
    recentFindings: openFindings.slice(0, 8),
    recentCompetitorChanges: changes.slice(0, 6),
    monitors: monitors.slice(0, 6),
  };
}
