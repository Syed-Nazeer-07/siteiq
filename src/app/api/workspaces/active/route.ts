import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { setActiveWorkspaceCookie } from "@/lib/auth/session";

const SwitchSchema = z.object({ workspaceId: z.string().min(1) });

export async function POST(req: Request) {
  let body: z.infer<typeof SwitchSchema>;
  try {
    body = SwitchSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "workspaceId required" }, { status: 400 });
  }

  const guard = await requireApiAuth(req, { workspaceId: body.workspaceId, minRole: "viewer" });
  if (!guard.ok) return guard.response;

  await setActiveWorkspaceCookie(guard.workspaceId);
  return NextResponse.json({ ok: true, workspaceId: guard.workspaceId });
}
