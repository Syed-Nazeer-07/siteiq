import { OverviewClient } from "@/components/dashboard/overview-client";
import { getAuthContext } from "@/lib/auth/session";
import { getWorkspaceDashboardData } from "@/lib/dashboard";

export const dynamic = "force-dynamic";

export default async function OverviewDashboardPage() {
  const auth = await getAuthContext();
  const wsId = auth?.activeWorkspace?.id;
  if (!wsId) return null;

  const initialData = await getWorkspaceDashboardData(wsId);
  return <OverviewClient initialData={initialData} />;
}
