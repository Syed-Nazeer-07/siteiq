import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";

const UpdateProjectSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  description: z.string().max(500).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiAuth(req, { minRole: "member" });
  if (!guard.ok) return guard.response;
  const { id } = await context.params;

  let body: z.infer<typeof UpdateProjectSchema>;
  try {
    body = UpdateProjectSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid project payload" }, { status: 400 });
  }

  const updated = await getDb().updateProject(guard.workspaceId, id, body);
  if (!updated) return NextResponse.json({ error: "Project not found" }, { status: 404 });
  return NextResponse.json({ project: updated });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiAuth(req, { minRole: "admin" });
  if (!guard.ok) return guard.response;
  const { id } = await context.params;

  const ok = await getDb().deleteProject(guard.workspaceId, id);
  if (!ok) return NextResponse.json({ error: "Project not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
