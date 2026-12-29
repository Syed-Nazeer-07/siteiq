import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";
import { buildPlaywrightTest } from "@/lib/export/playwright-test";

/** The run's problems as a Playwright test file. */
export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireApiAuth(req, { minRole: "viewer" });
  if (!guard.ok) return guard.response;
  const { id } = await context.params;

  const db = getDb();
  const run = await db.getTestRun(guard.workspaceId, id);
  if (!run) return NextResponse.json({ error: "Test run not found" }, { status: 404 });

  const { code, tests } = buildPlaywrightTest(await db.listFindingsForRun(guard.workspaceId, run.id));
  if (tests === 0) {
    return NextResponse.json({ error: "Nothing in this run can be replayed as a test" }, { status: 404 });
  }
  return new NextResponse(code, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="siteiq-${run.id.slice(0, 8)}.spec.ts"`,
    },
  });
}
