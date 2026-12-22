import { CompetitorsClient } from "@/components/competitors/competitors-client";
import { getAuthContext } from "@/lib/auth/session";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function CompetitorsPage() {
  const auth = await getAuthContext();
  const wsId = auth?.activeWorkspace?.id;
  if (!wsId) return null;

  const db = getDb();
  const [competitors, changes] = await Promise.all([
    db.listCompetitors(wsId),
    db.listCompetitorChanges(wsId, undefined, 50),
  ]);
  const initialSnapshots = competitors[0]
    ? await db.listWebsiteSnapshots(wsId, competitors[0].id)
    : [];

  return (
    <CompetitorsClient
      initialCompetitors={competitors}
      initialChanges={changes}
      initialSnapshots={initialSnapshots}
    />
  );
}
