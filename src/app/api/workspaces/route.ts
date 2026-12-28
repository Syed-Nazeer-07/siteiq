import { NextResponse } from "next/server";
import { z } from "zod";
import { slugifyWorkspaceName } from "@/lib/auth/crypto";
import { requireApiAuth } from "@/lib/auth/guards";
import { getAuthContext, setActiveWorkspaceCookie } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { getWorkspaceOverview } from "@/lib/workspace-overview";

const CreateWorkspaceSchema = z.object({
  name: z.string().min(2).max(80),
  retentionDays: z.number().int().min(7).max(365).optional(),
});

const UpdateWorkspaceSchema = z.object({
  workspaceId: z.string().min(1),
  name: z.string().min(2).max(80).optional(),
  retentionDays: z.number().int().min(7).max(365).optional(),
});

export async function GET(req: Request) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const activeId = auth.activeWorkspace?.id;
  const overview = activeId ? await getWorkspaceOverview(activeId) : { members: [], quota: null, auditLogs: [] };

  return NextResponse.json({
    workspaces: auth.workspaces,
    activeWorkspace: auth.activeWorkspace,
    ...overview,
  });
}

export async function POST(req: Request) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  let body: z.infer<typeof CreateWorkspaceSchema>;
  try {
    body = CreateWorkspaceSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Workspace name (2-80 chars) required." }, { status: 400 });
  }

  const db = getDb();
  const workspace = await db.createWorkspace({
    name: body.name,
    slug: slugifyWorkspaceName(body.name),
    owner_id: auth.user.id,
    retention_days: body.retentionDays ?? 90,
  });
  await setActiveWorkspaceCookie(workspace.id);
  await db.createAuditLog({
    workspace_id: workspace.id,
    user_id: auth.user.id,
    action: "workspace.created",
    resource_type: "workspace",
    resource_id: workspace.id,
  });

  return NextResponse.json({ workspace }, { status: 201 });
}

export async function PATCH(req: Request) {
  let body: z.infer<typeof UpdateWorkspaceSchema>;
  try {
    body = UpdateWorkspaceSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid workspace update payload" }, { status: 400 });
  }

  const guard = await requireApiAuth(req, { workspaceId: body.workspaceId, minRole: "admin" });
  if (!guard.ok) return guard.response;

  const db = getDb();
  const updated = await db.updateWorkspace(guard.workspaceId, {
    name: body.name,
    retention_days: body.retentionDays,
  });
  await db.createAuditLog({
    workspace_id: guard.workspaceId,
    user_id: guard.auth.user.id,
    action: "workspace.updated",
    resource_type: "workspace",
    resource_id: guard.workspaceId,
    metadata_json: body,
  });

  return NextResponse.json({ workspace: updated });
}
