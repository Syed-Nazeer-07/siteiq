import { getDb } from "@/lib/db";

/** Members, this month's quota and recent audit entries of one workspace. */
export async function getWorkspaceOverview(workspaceId: string) {
  const db = getDb();
  const [members, quota, auditLogs] = await Promise.all([
    db.listWorkspaceMembers(workspaceId),
    db.getOrCreateQuota(workspaceId, new Date().toISOString().slice(0, 7)),
    db.listAuditLogs(workspaceId, 50),
  ]);
  return { members, quota, auditLogs };
}
