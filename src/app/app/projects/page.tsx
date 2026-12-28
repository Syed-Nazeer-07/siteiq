import { ProjectsClient, type SafeWebsite } from "@/components/projects/projects-client";
import { getAuthContext } from "@/lib/auth/session";
import { getWebsiteSummaries } from "@/lib/dashboard";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  const auth = await getAuthContext();
  const wsId = auth?.activeWorkspace?.id;
  if (!wsId) return null;

  const db = getDb();
  const websitesQuery = db.listWebsites(wsId);
  const [projects, rawWebsites, latest] = await Promise.all([
    db.listProjects(wsId),
    websitesQuery,
    websitesQuery.then((list) => getWebsiteSummaries(wsId, list)),
  ]);

  const websites: SafeWebsite[] = rawWebsites.map(({ encrypted_credentials, ...rest }) => ({
    ...rest,
    hasCredentials: Boolean(encrypted_credentials),
  }));

  return <ProjectsClient initialProjects={projects} initialWebsites={websites} latest={latest} />;
}
