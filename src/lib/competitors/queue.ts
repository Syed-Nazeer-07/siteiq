import { getDb, type CompetitorRecord, type WebsiteSnapshotRecord } from "@/lib/db";

export async function triggerCompetitorSnapshotNow(
  competitor: CompetitorRecord
): Promise<WebsiteSnapshotRecord> {
  return getDb().createWebsiteSnapshot({
    workspace_id: competitor.workspace_id,
    competitor_id: competitor.id,
    url: competitor.url,
    status: "queued",
  });
}
