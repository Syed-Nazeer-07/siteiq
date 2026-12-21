import { summarizeCompetitorChanges } from "@/lib/ai";
import { getBrowserProvider } from "@/lib/browser";
import { getDb, type WebsiteSnapshotRecord } from "@/lib/db";
import { saveArtifactBuffer } from "@/lib/storage";
import { compareSnapshots } from "./diff";
import { normalizePageText } from "./normalizer";
export { triggerCompetitorSnapshotNow } from "./queue";

export async function executeCompetitorSnapshotJob(
  snapshot: WebsiteSnapshotRecord
): Promise<WebsiteSnapshotRecord | null> {
  const db = getDb();
  const competitor = await db.getCompetitor(snapshot.workspace_id, snapshot.competitor_id);
  if (!competitor) return null;

  const provider = getBrowserProvider();
  const capture = await provider.captureCompetitorPage(
    competitor.url,
    competitor.respect_robots_txt
  );

  if (capture.status === "blocked_by_robots" || capture.status === "failed") {
    const updated = await db.updateWebsiteSnapshot(snapshot.id, {
      status: capture.status,
      robots_allowed: capture.robotsAllowed,
      title: capture.title,
      raw_text: capture.errorMessage ?? "",
      captured_at: new Date().toISOString(),
    });
    return updated;
  }

  let screenshotId: string | null = null;
  if (capture.screenshotBuffer) {
    const key = `${snapshot.workspace_id}/snapshots/${snapshot.id}.png`;
    await saveArtifactBuffer(key, capture.screenshotBuffer, "image/png");
    const shot = await db.createScreenshot({
      workspace_id: snapshot.workspace_id,
      snapshot_id: snapshot.id,
      storage_key: key,
      mime_type: "image/png",
      width: capture.screenshotWidth,
      height: capture.screenshotHeight,
      byte_size: capture.screenshotBuffer.byteLength,
      label: `${competitor.name} snapshot`,
      is_failure: false,
    });
    screenshotId = shot.id;
  }

  const norm = normalizePageText(capture.rawText);

  const previousSnapshots = (
    await db.listWebsiteSnapshots(snapshot.workspace_id, competitor.id)
  ).filter((s) => s.id !== snapshot.id && s.status === "completed");
  const prevSnap = previousSnapshots[0] ?? null;

  const completedSnap = await db.updateWebsiteSnapshot(snapshot.id, {
    status: "completed",
    robots_allowed: true,
    title: capture.title,
    meta_description: capture.metaDescription,
    normalized_text_hash: norm.normalizedHash,
    raw_text: capture.rawText,
    normalized_text: norm.normalizedText,
    sections_json: capture.sections,
    pricing_json: capture.pricing,
    nav_links_json: capture.navLinks,
    announcements_json: capture.announcements,
    tech_stack_json: capture.techStack,
    screenshot_id: screenshotId,
    captured_at: new Date().toISOString(),
  });

  await db.updateCompetitor(competitor.workspace_id, competitor.id, {
    last_snapshot_at: new Date().toISOString(),
  });

  if (prevSnap && completedSnap) {
    const comparison = compareSnapshots(prevSnap, completedSnap, norm.noiseLinesFiltered);
    if (comparison.hasMeaningfulChanges) {
      const aiSummary = await summarizeCompetitorChanges(
        competitor.name,
        prevSnap.id,
        completedSnap.id,
        comparison.changes
      );

      for (const ch of comparison.changes) {
        const created = await db.createCompetitorChange({
          workspace_id: competitor.workspace_id,
          competitor_id: competitor.id,
          from_snapshot_id: prevSnap.id,
          to_snapshot_id: completedSnap.id,
          category: ch.category,
          severity: ch.severity,
          title: ch.title,
          summary: ch.summary,
          diff_json: ch.diff_json,
          ai_positioning_summary: `${aiSummary.positioningSummary} Recommendation: ${aiSummary.recommendedResponse}`,
          evidence_json: {
            ...ch.evidence_json,
            aiProvider: aiSummary.provider,
            snapshotIds: aiSummary.evidenceSnapshotIds,
          },
          noise_filtered_count: norm.noiseLinesFiltered,
        });

        await db.createNotification({
          workspace_id: competitor.workspace_id,
          type: "competitor_change",
          severity: ch.severity,
          title: `${competitor.name}: ${ch.title}`,
          message: ch.summary,
          entity_type: "competitor_change",
          entity_id: created.id,
        });
      }
    }
  }

  return completedSnap;
}
