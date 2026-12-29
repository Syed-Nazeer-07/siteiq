import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";
import { kickQueue } from "@/lib/jobs/kick";
import type { DockRun } from "@/lib/runs";
import { isActiveRun } from "@/lib/runs";
import { runOutcome } from "@/lib/verdict";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/** Runs in progress, plus any the browser is still showing (`ids`), for the panel that follows you around. */
export async function GET(req: Request) {
  const guard = await requireApiAuth(req, { minRole: "viewer" });
  if (!guard.ok) return guard.response;
  const wanted = new Set((new URL(req.url).searchParams.get("ids") ?? "").split(",").filter(Boolean).slice(0, 10));

  const db = getDb();
  const { items } = await db.listTestRuns(guard.workspaceId, { limit: 20 });
  const picked = items.filter((r) => isActiveRun(r.status) || wanted.has(r.id)).slice(0, 5);
  // Same safety net as the live view: pick a run up again if the request that queued it was cut short.
  if (picked.some((r) => r.status === "queued")) kickQueue();

  const runs: DockRun[] = await Promise.all(
    picked.map(async (run) => {
      const [steps, findings] = await Promise.all([
        db.listExecutionSteps(guard.workspaceId, run.id),
        db.listFindingsForRun(guard.workspaceId, run.id),
      ]);
      return {
        id: run.id,
        status: run.status,
        outcome: runOutcome(run),
        url: run.target_url,
        action: run.current_action,
        screenshotId: [...steps].reverse().find((s) => s.screenshot_id)?.screenshot_id ?? null,
        issues: new Set(findings.map((f) => `${f.title}|${f.description}`)).size,
      };
    })
  );

  return NextResponse.json({ runs });
}
