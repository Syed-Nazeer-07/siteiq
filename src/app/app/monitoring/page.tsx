import { MonitoringClient } from "@/components/monitoring/monitoring-client";
import { getAuthContext } from "@/lib/auth/session";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function MonitoringPage() {
  const auth = await getAuthContext();
  const wsId = auth?.activeWorkspace?.id;
  if (!wsId) return null;

  const db = getDb();
  const [configs, events, websites, competitors] = await Promise.all([
    db.listMonitoringConfigs(wsId),
    db.listMonitoringEvents(wsId, undefined, 80),
    db.listWebsites(wsId),
    db.listCompetitors(wsId),
  ]);

  return (
    <MonitoringClient
      initialConfigs={configs}
      initialEvents={events}
      websites={websites.map((w) => ({ id: w.id, name: w.name, url: w.url }))}
      competitors={competitors}
    />
  );
}
