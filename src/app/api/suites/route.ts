import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";
import { checkDestructiveInstruction } from "@/lib/security/action-guard";

const CreateSuiteSchema = z.object({
  websiteId: z.string().min(1),
  name: z.string().min(2).max(120),
  description: z.string().max(500).optional(),
  mode: z.enum(["auto", "nl", "custom"]),
  nlPrompt: z.string().max(2000).optional(),
  cases: z
    .array(
      z.object({
        name: z.string().min(2).max(120),
        instruction: z.string().min(2).max(1000),
      })
    )
    .optional(),
});

export async function GET(req: Request) {
  const guard = await requireApiAuth(req, { minRole: "viewer" });
  if (!guard.ok) return guard.response;
  const { searchParams } = new URL(req.url);
  const websiteId = searchParams.get("websiteId") ?? undefined;
  const db = getDb();
  const suites = await db.listTestSuites(guard.workspaceId, websiteId);
  const casesBySuite = await db.listTestCasesForSuites(
    guard.workspaceId,
    suites.map((s) => s.id)
  );
  const withCases = suites.map((s) => ({
    ...s,
    cases: casesBySuite.get(s.id) ?? [],
  }));
  return NextResponse.json({ suites: withCases });
}

export async function POST(req: Request) {
  const guard = await requireApiAuth(req, { minRole: "member" });
  if (!guard.ok) return guard.response;

  let body: z.infer<typeof CreateSuiteSchema>;
  try {
    body = CreateSuiteSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid test suite payload" }, { status: 400 });
  }

  if (body.nlPrompt) {
    const check = checkDestructiveInstruction(body.nlPrompt);
    if (check.blocked) {
      return NextResponse.json({ error: check.reason }, { status: 400 });
    }
  }
  for (const tc of body.cases ?? []) {
    const check = checkDestructiveInstruction(tc.instruction);
    if (check.blocked) {
      return NextResponse.json({ error: `Case "${tc.name}": ${check.reason}` }, { status: 400 });
    }
  }

  const db = getDb();
  const website = await db.getWebsite(guard.workspaceId, body.websiteId);
  if (!website) {
    return NextResponse.json({ error: "Website not found in workspace" }, { status: 404 });
  }

  const suite = await db.createTestSuite({
    workspace_id: guard.workspaceId,
    project_id: website.project_id,
    website_id: website.id,
    name: body.name,
    description: body.description,
    mode: body.mode,
    nl_prompt: body.nlPrompt ?? null,
  });

  const createdCases = [];
  for (let i = 0; i < (body.cases ?? []).length; i += 1) {
    const tc = body.cases![i]!;
    createdCases.push(
      await db.createTestCase({
        workspace_id: guard.workspaceId,
        suite_id: suite.id,
        name: tc.name,
        instruction: tc.instruction,
        order_index: i,
      })
    );
  }

  return NextResponse.json({ suite: { ...suite, cases: createdCases } }, { status: 201 });
}
