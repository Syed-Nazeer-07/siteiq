import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";

export async function GET(req: Request) {
  const guard = await requireApiAuth(req, { minRole: "viewer" });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const baseId = searchParams.get("base");
  const targetId = searchParams.get("target");
  if (!baseId || !targetId) {
    return NextResponse.json({ error: "base and target run IDs are required." }, { status: 400 });
  }

  const db = getDb();
  const [baseRun, targetRun] = await Promise.all([
    db.getTestRun(guard.workspaceId, baseId),
    db.getTestRun(guard.workspaceId, targetId),
  ]);
  if (!baseRun || !targetRun) {
    return NextResponse.json({ error: "One or both test runs not found" }, { status: 404 });
  }

  const [baseFindings, targetFindings] = await Promise.all([
    db.listFindingsForRun(guard.workspaceId, baseRun.id),
    db.listFindingsForRun(guard.workspaceId, targetRun.id),
  ]);

  const keyOf = (f: { category: string; title: string; page_url: string }) =>
    `${f.category}|${f.title}|${f.page_url}`;

  const baseKeys = new Set(baseFindings.map(keyOf));
  const targetKeys = new Set(targetFindings.map(keyOf));

  const newFindings = targetFindings.filter((f) => !baseKeys.has(keyOf(f)));
  const resolvedFindings = baseFindings.filter((f) => !targetKeys.has(keyOf(f)));

  return NextResponse.json({
    baseRun,
    targetRun,
    scoreDelta:
      baseRun.health_score !== null && targetRun.health_score !== null
        ? targetRun.health_score - baseRun.health_score
        : null,
    newFindings,
    resolvedFindings,
    unchangedCount: targetFindings.length - newFindings.length,
  });
}
