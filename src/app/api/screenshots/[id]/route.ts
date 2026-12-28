import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";
import { readArtifactBuffer } from "@/lib/storage";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiAuth(req, { minRole: "viewer" });
  if (!guard.ok) return guard.response;
  const { id } = await context.params;

  const shot = await getDb().getScreenshot(guard.workspaceId, id);
  if (!shot) {
    return NextResponse.json({ error: "Screenshot not found" }, { status: 404 });
  }

  const buffer = await readArtifactBuffer(shot.storage_key);
  if (!buffer) {
    return NextResponse.json({ error: "Screenshot file unavailable" }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": shot.mime_type || "image/png",
      // A screenshot never changes once taken.
      "Cache-Control": "private, max-age=2592000, immutable",
    },
  });
}
