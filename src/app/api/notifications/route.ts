import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";
import { isEmailConfigured } from "@/lib/monitoring/notifier";

export async function GET(req: Request) {
  const guard = await requireApiAuth(req, { minRole: "viewer" });
  if (!guard.ok) return guard.response;
  const { searchParams } = new URL(req.url);
  const unreadOnly = searchParams.get("unreadOnly") === "true";

  const notifications = await getDb().listNotifications(guard.workspaceId, {
    unreadOnly,
    limit: 100,
  });

  return NextResponse.json({
    notifications,
    emailConfigured: isEmailConfigured(),
  });
}

export async function POST(req: Request) {
  const guard = await requireApiAuth(req, { minRole: "viewer" });
  if (!guard.ok) return guard.response;
  await getDb().markAllNotificationsRead(guard.workspaceId);
  return NextResponse.json({ ok: true });
}
