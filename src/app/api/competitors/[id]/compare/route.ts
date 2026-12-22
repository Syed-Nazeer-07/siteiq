import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { compareSnapshots } from "@/lib/competitors/diff";
import { getDb } from "@/lib/db";
import { readArtifactBuffer } from "@/lib/storage";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiAuth(req, { minRole: "viewer" });
  if (!guard.ok) return guard.response;
  const { id } = await context.params;
  const { searchParams } = new URL(req.url);
  const fromId = searchParams.get("from");
  const toId = searchParams.get("to");

  if (!fromId || !toId) {
    return NextResponse.json({ error: "from and to snapshot IDs are required." }, { status: 400 });
  }

  const db = getDb();
  const [fromSnap, toSnap] = await Promise.all([
    db.getWebsiteSnapshot(guard.workspaceId, fromId),
    db.getWebsiteSnapshot(guard.workspaceId, toId),
  ]);

  if (
    !fromSnap ||
    !toSnap ||
    fromSnap.competitor_id !== id ||
    toSnap.competitor_id !== id
  ) {
    return NextResponse.json({ error: "Snapshots not found for competitor" }, { status: 404 });
  }

  let visualDeltaPct: number | null = null;
  if (fromSnap.screenshot_id && toSnap.screenshot_id) {
    const [s1, s2] = await Promise.all([
      db.getScreenshot(guard.workspaceId, fromSnap.screenshot_id),
      db.getScreenshot(guard.workspaceId, toSnap.screenshot_id),
    ]);
    if (s1 && s2) {
      const [b1, b2] = await Promise.all([
        readArtifactBuffer(s1.storage_key),
        readArtifactBuffer(s2.storage_key),
      ]);
      if (b1 && b2) {
        const minLen = Math.min(b1.length, b2.length);
        const maxLen = Math.max(b1.length, b2.length, 1);
        const diffBytes = maxLen - minLen;
        const step = Math.max(1, Math.floor(minLen / 4096));
        let sampled = 0;
        let diffSampled = 0;
        for (let i = 0; i < minLen; i += step) {
          sampled += 1;
          if (b1[i] !== b2[i]) diffSampled += 1;
        }
        const byteRatio = sampled > 0 ? diffSampled / sampled : 0;
        const sizeRatio = diffBytes / maxLen;
        visualDeltaPct = Math.min(
          100,
          Math.round((byteRatio * 0.7 + sizeRatio * 0.3) * 1000) / 10
        );
      }
    }
  }

  const comparison = compareSnapshots(fromSnap, toSnap);
  return NextResponse.json({
    fromSnapshot: fromSnap,
    toSnapshot: toSnap,
    visualDeltaPct,
    comparison,
  });
}
