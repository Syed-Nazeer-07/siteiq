import { NextResponse } from "next/server";
import { z } from "zod";
import { hashPassword, slugifyWorkspaceName } from "@/lib/auth/crypto";
import { createLocalSessionCookie, setActiveWorkspaceCookie } from "@/lib/auth/session";
import { getDb, isSupabaseConfigured } from "@/lib/db";
import { checkRateLimit } from "@/lib/security/rate-limit";

const SignupSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2).max(80),
  password: z.string().min(8).max(128),
  workspaceName: z.string().min(2).max(80).optional(),
});

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  const rl = checkRateLimit(`signup:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  if (isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Use Supabase client signUp when Supabase Auth is configured." },
      { status: 400 }
    );
  }

  let body: z.infer<typeof SignupSchema>;
  try {
    body = SignupSchema.parse(await req.json());
  } catch (err) {
    return NextResponse.json(
      { error: "Invalid signup payload", details: err instanceof Error ? err.message : undefined },
      { status: 400 }
    );
  }

  const db = getDb();
  const existing = await db.getUserByEmail(body.email);
  if (existing) {
    return NextResponse.json(
      { error: "An account with this email already exists." },
      { status: 409 }
    );
  }

  const passwordHash = await hashPassword(body.password);
  const user = await db.createUser({
    email: body.email,
    name: body.name,
    password_hash: passwordHash,
    auth_provider: "email",
  });

  let workspace = null;
  if (body.workspaceName) {
    workspace = await db.createWorkspace({
      name: body.workspaceName,
      slug: slugifyWorkspaceName(body.workspaceName),
      owner_id: user.id,
    });
    await setActiveWorkspaceCookie(workspace.id);
    await db.createAuditLog({
      workspace_id: workspace.id,
      user_id: user.id,
      action: "workspace.created",
      resource_type: "workspace",
      resource_id: workspace.id,
      ip_address: ip,
    });
  }

  const { token } = await createLocalSessionCookie(
    user.id,
    req.headers.get("user-agent") ?? ""
  );

  return NextResponse.json(
    {
      user: { id: user.id, email: user.email, name: user.name },
      workspace,
      token,
    },
    { status: 201 }
  );
}
