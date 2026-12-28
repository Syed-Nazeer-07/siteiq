import { LiveExecutionViewer } from "@/components/live-execution-viewer";
import { getAuthContext } from "@/lib/auth/session";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function LiveRunPage({
  params,
}: {
  params: Promise<{ runId: string }>;
}) {
  const { runId } = await params;
  const auth = await getAuthContext();
  const wsId = auth?.activeWorkspace?.id;

  let initialData = null;
  if (wsId) {
    const db = getDb();
    const [run, steps, findings, screenshots] = await Promise.all([
      db.getTestRun(wsId, runId),
      db.listExecutionSteps(wsId, runId),
      db.listFindingsForRun(wsId, runId),
      db.listScreenshotsForRun(wsId, runId),
    ]);
    if (run) initialData = { run, steps, findings, screenshots };
  }

  return <LiveExecutionViewer runId={runId} initialData={initialData} />;
}
