import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiAuth(req, { minRole: "viewer" });
  if (!guard.ok) return guard.response;
  const { id } = await context.params;

  const db = getDb();
  const run = await db.getTestRun(guard.workspaceId, id);
  if (!run) return NextResponse.json({ error: "Test run not found" }, { status: 404 });

  const [steps, findings, screenshots, website] = await Promise.all([
    db.listExecutionSteps(guard.workspaceId, run.id),
    db.listFindingsForRun(guard.workspaceId, run.id),
    db.listScreenshotsForRun(guard.workspaceId, run.id),
    db.getWebsite(guard.workspaceId, run.website_id),
  ]);

  return NextResponse.json({
    run,
    steps,
    findings,
    screenshots,
    website: website
      ? { id: website.id, name: website.name, url: website.url, is_authorized: website.is_authorized }
      : null,
  });
}
