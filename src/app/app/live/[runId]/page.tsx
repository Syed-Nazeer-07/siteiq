import { LiveExecutionViewer } from "@/components/live-execution-viewer";

export const dynamic = "force-dynamic";

export default async function LiveRunPage({
  params,
}: {
  params: Promise<{ runId: string }>;
}) {
  const { runId } = await params;
  return <LiveExecutionViewer runId={runId} />;
}
