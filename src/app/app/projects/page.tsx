import { ProjectsClient, type SafeWebsite } from "@/components/projects/projects-client";
import { getAuthContext } from "@/lib/auth/session";
import { getWorkspaceDashboardData } from "@/lib/dashboard";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  const auth = await getAuthContext();
  const wsId = auth?.activeWorkspace?.id;
  if (!wsId) return null;

  const db = getDb();
  const [projects, rawWebsites, dashboard] = await Promise.all([
    db.listProjects(wsId),
    db.listWebsites(wsId),
    getWorkspaceDashboardData(wsId),
  ]);
  const latest = Object.fromEntries(
    dashboard.websites.flatMap((w) =>
      w.report
        ? [[w.id, { cover: w.report.pages[0]?.screenshotId ?? null, issues: new Set(w.report.findings.map((f) => `${f.title}|${f.description}`)).size, runId: w.report.runId }]]
        : []
    )
  );

  const websites: SafeWebsite[] = rawWebsites.map(({ encrypted_credentials, ...rest }) => ({
    ...rest,
    hasCredentials: Boolean(encrypted_credentials),
  }));

  return <ProjectsClient initialProjects={projects} initialWebsites={websites} latest={latest} />;
}
