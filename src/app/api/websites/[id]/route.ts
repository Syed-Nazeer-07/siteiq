import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";
import { encryptSecretJson } from "@/lib/security/redactor";
import { validateUrlWithDns } from "@/lib/security/url-validator";

const UpdateWebsiteSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  url: z.string().url().optional(),
  isAuthorized: z.boolean().optional(),
  ownershipConfirmed: z.boolean().optional(),
  ownershipNote: z.string().max(300).optional(),
  testCredentials: z
    .object({
      email: z.string().optional(),
      username: z.string().optional(),
      password: z.string().optional(),
    })
    .nullable()
    .optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiAuth(req, { minRole: "member" });
  if (!guard.ok) return guard.response;
  const { id } = await context.params;

  let body: z.infer<typeof UpdateWebsiteSchema>;
  try {
    body = UpdateWebsiteSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid website update payload" }, { status: 400 });
  }

  let normalizedUrl: string | undefined;
  if (body.url) {
    const ssrf = await validateUrlWithDns(body.url);
    if (!ssrf.valid || !ssrf.normalizedUrl) {
      return NextResponse.json({ error: ssrf.reason ?? "Blocked URL" }, { status: 400 });
    }
    normalizedUrl = ssrf.normalizedUrl;
  }

  const db = getDb();
  const existing = await db.getWebsite(guard.workspaceId, id);
  if (!existing) return NextResponse.json({ error: "Website not found" }, { status: 404 });

  const nextOwned = body.ownershipConfirmed ?? existing.ownership_confirmed;
  const nextAuth = (body.isAuthorized ?? existing.is_authorized) && nextOwned;

  let encrypted_credentials = existing.encrypted_credentials;
  if (body.testCredentials === null) {
    encrypted_credentials = null;
  } else if (body.testCredentials) {
    if (!nextAuth) {
      return NextResponse.json(
        { error: "Authorization & ownership confirmation required for test credentials." },
        { status: 400 }
      );
    }
    encrypted_credentials = encryptSecretJson(body.testCredentials);
  }

  const updated = await db.updateWebsite(guard.workspaceId, id, {
    name: body.name,
    url: normalizedUrl,
    is_authorized: nextAuth,
    ownership_confirmed: nextOwned,
    ownership_note: body.ownershipNote,
    encrypted_credentials,
  });

  if (!updated) return NextResponse.json({ error: "Website not found" }, { status: 404 });
  const { encrypted_credentials: ec, ...safe } = updated;
  return NextResponse.json({ website: { ...safe, hasCredentials: Boolean(ec) } });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiAuth(req, { minRole: "admin" });
  if (!guard.ok) return guard.response;
  const { id } = await context.params;
  const ok = await getDb().deleteWebsite(guard.workspaceId, id);
  if (!ok) return NextResponse.json({ error: "Website not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
