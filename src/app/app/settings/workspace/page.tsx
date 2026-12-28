import { WorkspaceSettings } from "@/components/settings/workspace-settings";
import { getAuthContext } from "@/lib/auth/session";
import { getSystemStatus } from "@/lib/system-status";
import { getWorkspaceOverview } from "@/lib/workspace-overview";

export const dynamic = "force-dynamic";

export default async function WorkspaceSettingsPage() {
  const auth = await getAuthContext();
  const workspace = auth?.activeWorkspace;
  if (!workspace) return null;

  const [overview, health] = await Promise.all([getWorkspaceOverview(workspace.id), getSystemStatus()]);
  // Keyed, so switching workspace starts the form again from the new one.
  return <WorkspaceSettings key={workspace.id} bundle={{ ...overview, activeWorkspace: workspace }} health={health} />;
}
