import { ReportsClient } from "@/components/reports/reports-client";
import { getAuthContext } from "@/lib/auth/session";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const auth = await getAuthContext();
  const wsId = auth?.activeWorkspace?.id;
  if (!wsId) return null;

  const reports = await getDb().listReports(wsId);
  return <ReportsClient initialReports={reports} />;
}
