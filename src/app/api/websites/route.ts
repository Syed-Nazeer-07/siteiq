import { after, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";
import { encryptSecretJson } from "@/lib/security/redactor";
import { safeFetch } from "@/lib/security/safe-fetch";
import { nameFromAddress, nameFromHtml } from "@/lib/site-name";
import { validateUrlWithDns } from "@/lib/security/url-validator";

const CreateWebsiteSchema = z.object({
  projectId: z.string().min(1),
  /** Read from the page when left out. */
  name: z.string().trim().min(2).max(100).optional(),
  url: z.string().url(),
  isAuthorized: z.boolean().default(false),
  ownershipConfirmed: z.boolean().default(false),
  ownershipNote: z.string().max(300).optional(),
  testCredentials: z
    .object({
      email: z.string().optional(),
      username: z.string().optional(),
      password: z.string().optional(),
    })
    .optional(),
});

async function detectName(url: string): Promise<string> {
  try {
    const page = await safeFetch(url, { timeoutMs: 4000, maxBytes: 200_000 });
    const name = page.status < 400 ? nameFromHtml(page.body) : null;
    if (name) return name;
  } catch {
    // An unreachable page can still be added; the address names it.
  }
  return nameFromAddress(url);
}

function sanitizeWebsite<T extends { encrypted_credentials: string | null }>(w: T) {
  const { encrypted_credentials, ...rest } = w;
  return { ...rest, hasCredentials: Boolean(encrypted_credentials) };
}

export async function GET(req: Request) {
  const guard = await requireApiAuth(req, { minRole: "viewer" });
  if (!guard.ok) return guard.response;
  const { searchParams } = new URL(req.url);
  const projectId = searchParams.get("projectId") ?? undefined;
  const list = await getDb().listWebsites(guard.workspaceId, projectId);
  return NextResponse.json({ websites: list.map(sanitizeWebsite) });
}

export async function POST(req: Request) {
  const guard = await requireApiAuth(req, { minRole: "member" });
  if (!guard.ok) return guard.response;

  let body: z.infer<typeof CreateWebsiteSchema>;
  try {
    body = CreateWebsiteSchema.parse(await req.json());
  } catch (err) {
    return NextResponse.json(
      { error: "Invalid website payload", details: err instanceof Error ? err.message : undefined },
      { status: 400 }
    );
  }

  const db = getDb();
  const [ssrf, project] = await Promise.all([
    validateUrlWithDns(body.url),
    db.getProject(guard.workspaceId, body.projectId),
  ]);
  if (!ssrf.valid || !ssrf.normalizedUrl) {
    return NextResponse.json({ error: ssrf.reason ?? "Blocked URL" }, { status: 400 });
  }

  if (!project) {
    return NextResponse.json({ error: "Project not found in workspace" }, { status: 404 });
  }

  if (body.testCredentials && (!body.isAuthorized || !body.ownershipConfirmed)) {
    return NextResponse.json(
      {
        error:
          "Storing test credentials requires explicit authorization and ownership confirmation.",
      },
      { status: 400 }
    );
  }

  const encrypted =
    body.testCredentials &&
    (body.testCredentials.password || body.testCredentials.email || body.testCredentials.username)
      ? encryptSecretJson(body.testCredentials)
      : null;

  const website = await db.createWebsite({
    workspace_id: guard.workspaceId,
    project_id: project.id,
    name: body.name ?? (await detectName(ssrf.normalizedUrl)),
    url: ssrf.normalizedUrl,
    is_authorized: body.isAuthorized && body.ownershipConfirmed,
    ownership_confirmed: body.ownershipConfirmed,
    ownership_note: body.ownershipNote ?? "",
    encrypted_credentials: encrypted,
  });

  after(() =>
    db.createAuditLog({
      workspace_id: guard.workspaceId,
      user_id: guard.auth.user.id,
      action: "website.created",
      resource_type: "website",
      resource_id: website.id,
      metadata_json: { url: website.url, isAuthorized: website.is_authorized },
    })
  );

  return NextResponse.json({ website: sanitizeWebsite(website) }, { status: 201 });
}
