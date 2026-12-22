import { HistoryClient } from "@/components/history/history-client";
import { getAuthContext } from "@/lib/auth/session";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function TestHistoryPage() {
  const auth = await getAuthContext();
  const wsId = auth?.activeWorkspace?.id;
  if (!wsId) return null;

  const { items } = await getDb().listTestRuns(wsId, { limit: 50 });
  return <HistoryClient initialRuns={items} />;
}
