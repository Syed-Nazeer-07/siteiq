import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";
import { checkDestructiveInstruction } from "@/lib/security/action-guard";

const CreateCaseSchema = z.object({
  name: z.string().min(2).max(120),
  instruction: z.string().min(2).max(1000),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiAuth(req, { minRole: "member" });
  if (!guard.ok) return guard.response;
  const { id } = await context.params;

  let body: z.infer<typeof CreateCaseSchema>;
  try {
    body = CreateCaseSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid test case payload" }, { status: 400 });
  }

  const safety = checkDestructiveInstruction(body.instruction);
  if (safety.blocked) {
    return NextResponse.json({ error: safety.reason }, { status: 400 });
  }

  const db = getDb();
  const suite = await db.getTestSuite(guard.workspaceId, id);
  if (!suite) return NextResponse.json({ error: "Test suite not found" }, { status: 404 });

  const existing = await db.listTestCases(guard.workspaceId, suite.id);
  const testCase = await db.createTestCase({
    workspace_id: guard.workspaceId,
    suite_id: suite.id,
    name: body.name,
    instruction: body.instruction,
    order_index: existing.length,
  });

  return NextResponse.json({ testCase }, { status: 201 });
}
