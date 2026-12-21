import { NextResponse } from "next/server";
import { getDb, type WorkspaceMemberRecord, type WorkspaceRole } from "@/lib/db";
import { getAuthContext, type AuthenticatedContext } from "./session";

const ROLE_WEIGHT: Record<WorkspaceRole, number> = {
  viewer: 1,
  member: 2,
  admin: 3,
  owner: 4,
};

export function hasMinRole(actual: WorkspaceRole, min: WorkspaceRole): boolean {
  return ROLE_WEIGHT[actual] >= ROLE_WEIGHT[min];
}

export async function requireApiAuth(
  req: Request,
  options?: { workspaceId?: string; minRole?: WorkspaceRole }
): Promise<
  | {
      ok: true;
      auth: AuthenticatedContext;
      workspaceId: string;
      membership: WorkspaceMemberRecord;
    }
  | { ok: false; response: NextResponse }
> {
  const auth = await getAuthContext(req);
  if (!auth) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Authentication required" }, { status: 401 }),
    };
  }

  const targetWorkspaceId =
    options?.workspaceId ??
    req.headers.get("x-workspace-id") ??
    auth.activeWorkspace?.id;

  if (!targetWorkspaceId) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "No active workspace found. Complete onboarding first." },
        { status: 400 }
      ),
    };
  }

  const membership = await getDb().getWorkspaceMembership(targetWorkspaceId, auth.user.id);
  if (!membership) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Forbidden: you do not have access to this workspace" },
        { status: 403 }
      ),
    };
  }

  const minRole = options?.minRole ?? "viewer";
  if (!hasMinRole(membership.role, minRole)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: `Forbidden: requires ${minRole} role or higher` },
        { status: 403 }
      ),
    };
  }

  return { ok: true, auth, workspaceId: targetWorkspaceId, membership };
}
