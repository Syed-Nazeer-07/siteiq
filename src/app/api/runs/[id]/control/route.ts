import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";

const ControlSchema = z.object({
  signal: z.enum(["pause", "resume", "stop"]),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiAuth(req, { minRole: "member" });
  if (!guard.ok) return guard.response;
  const { id } = await context.params;

  let body: z.infer<typeof ControlSchema>;
  try {
    body = ControlSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Control signal must be pause, resume, or stop." }, { status: 400 });
  }

  const db = getDb();
  const run = await db.setRunControlSignal(guard.workspaceId, id, body.signal);
  if (!run) return NextResponse.json({ error: "Test run not found" }, { status: 404 });

  await db.createAuditLog({
    workspace_id: guard.workspaceId,
    user_id: guard.auth.user.id,
    action: `test_run.${body.signal}`,
    resource_type: "test_run",
    resource_id: run.id,
  });

  return NextResponse.json({ run });
}
