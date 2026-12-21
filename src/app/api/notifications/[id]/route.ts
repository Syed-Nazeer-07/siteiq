import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";

const PatchNotifSchema = z.object({ isRead: z.boolean() });

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiAuth(req, { minRole: "viewer" });
  if (!guard.ok) return guard.response;
  const { id } = await context.params;

  let body: z.infer<typeof PatchNotifSchema>;
  try {
    body = PatchNotifSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const ok = await getDb().markNotificationRead(guard.workspaceId, id, body.isRead);
  if (!ok) return NextResponse.json({ error: "Notification not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
