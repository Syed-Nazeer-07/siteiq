import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";

const CreateProjectSchema = z.object({
  name: z.string().min(2).max(100),
  description: z.string().max(500).optional(),
});

export async function GET(req: Request) {
  const guard = await requireApiAuth(req, { minRole: "viewer" });
  if (!guard.ok) return guard.response;
  const projects = await getDb().listProjects(guard.workspaceId);
  return NextResponse.json({ projects });
}

export async function POST(req: Request) {
  const guard = await requireApiAuth(req, { minRole: "member" });
  if (!guard.ok) return guard.response;

  let body: z.infer<typeof CreateProjectSchema>;
  try {
    body = CreateProjectSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Project name (2-100 chars) required." }, { status: 400 });
  }

  const db = getDb();
  const project = await db.createProject({
    workspace_id: guard.workspaceId,
    name: body.name,
    description: body.description,
  });
  await db.createAuditLog({
    workspace_id: guard.workspaceId,
    user_id: guard.auth.user.id,
    action: "project.created",
    resource_type: "project",
    resource_id: project.id,
  });

  return NextResponse.json({ project }, { status: 201 });
}
