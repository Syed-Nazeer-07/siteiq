import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";
import { validateUrlWithDns } from "@/lib/security/url-validator";

const CreateCompetitorSchema = z.object({
  name: z.string().min(2).max(100),
  url: z.string().url(),
  projectId: z.string().optional().nullable(),
  industry: z.string().max(100).optional(),
  notes: z.string().max(500).optional(),
  respectRobotsTxt: z.boolean().default(true),
});

export async function GET(req: Request) {
  const guard = await requireApiAuth(req, { minRole: "viewer" });
  if (!guard.ok) return guard.response;
  const db = getDb();
  const [competitors, changes] = await Promise.all([
    db.listCompetitors(guard.workspaceId),
    db.listCompetitorChanges(guard.workspaceId, undefined, 50),
  ]);
  return NextResponse.json({ competitors, changes });
}

export async function POST(req: Request) {
  const guard = await requireApiAuth(req, { minRole: "member" });
  if (!guard.ok) return guard.response;

  let body: z.infer<typeof CreateCompetitorSchema>;
  try {
    body = CreateCompetitorSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Valid competitor name and URL required." }, { status: 400 });
  }

  const ssrf = await validateUrlWithDns(body.url);
  if (!ssrf.valid || !ssrf.normalizedUrl) {
    return NextResponse.json({ error: ssrf.reason ?? "Blocked URL" }, { status: 400 });
  }

  const db = getDb();
  if (body.projectId && !(await db.getProject(guard.workspaceId, body.projectId))) {
    return NextResponse.json({ error: "Project not found in workspace" }, { status: 404 });
  }

  const competitor = await db.createCompetitor({
    workspace_id: guard.workspaceId,
    project_id: body.projectId ?? null,
    name: body.name,
    url: ssrf.normalizedUrl,
    industry: body.industry,
    notes: body.notes,
    respect_robots_txt: body.respectRobotsTxt,
  });

  await db.createAuditLog({
    workspace_id: guard.workspaceId,
    user_id: guard.auth.user.id,
    action: "competitor.created",
    resource_type: "competitor",
    resource_id: competitor.id,
    metadata_json: { url: competitor.url },
  });

  return NextResponse.json({ competitor }, { status: 201 });
}
