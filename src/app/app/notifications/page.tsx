import { NotificationsClient } from "@/components/notifications/notifications-client";
import { getAuthContext } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { isEmailConfigured } from "@/lib/monitoring/notifier";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const auth = await getAuthContext();
  const wsId = auth?.activeWorkspace?.id;
  if (!wsId) return null;

  const notifications = await getDb().listNotifications(wsId, { limit: 100 });
  return (
    <NotificationsClient
      initialNotifications={notifications}
      emailConfigured={isEmailConfigured()}
    />
  );
}
