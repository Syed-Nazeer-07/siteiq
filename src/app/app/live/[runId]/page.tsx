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
    const run = await db.getTestRun(wsId, runId);
    if (run) {
      const [steps, findings, screenshots] = await Promise.all([
        db.listExecutionSteps(wsId, run.id),
        db.listFindingsForRun(wsId, run.id),
        db.listScreenshotsForRun(wsId, run.id),
      ]);
      initialData = { run, steps, findings, screenshots };
    }
  }

  return <LiveExecutionViewer runId={runId} initialData={initialData} />;
}
