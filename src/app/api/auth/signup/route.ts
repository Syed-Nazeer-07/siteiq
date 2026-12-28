import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { hashPassword, slugifyWorkspaceName } from "@/lib/auth/crypto";
import {
  createLocalSessionCookie,
  setActiveWorkspaceCookie,
  setSupabaseSessionCookie,
} from "@/lib/auth/session";
import { getDb, isSupabaseConfigured } from "@/lib/db";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getMissingConfig, SETUP_MESSAGE } from "@/lib/config";

const SignupSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2).max(80),
  password: z.string().min(8).max(128),
  workspaceName: z.string().min(2).max(80).optional(),
});

export async function POST(req: Request) {
  if (getMissingConfig().length > 0) {
    return NextResponse.json({ error: SETUP_MESSAGE }, { status: 503 });
  }
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  const rl = await checkRateLimit(`signup:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests" },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: z.infer<typeof SignupSchema>;
  try {
    body = SignupSchema.parse(await req.json());
  } catch (err) {
    const field = err instanceof z.ZodError ? err.issues[0]?.path[0] : undefined;
    const messages: Record<string, string> = {
      email: "Enter a valid email address.",
      name: "Enter your name, at least 2 characters.",
      password: "Use a password of 8 to 128 characters.",
      workspaceName: "Team or project names need at least 2 characters.",
    };
    return NextResponse.json(
      { error: messages[String(field)] ?? "Check the form and try again." },
      { status: 400 }
    );
  }

  const db = getDb();
  const workspaceName = body.workspaceName ?? `${body.name.trim().split(/\s+/)[0]}'s workspace`;

  if (isSupabaseConfigured()) {
    const adminClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );
    const anonClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );

    const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
      email: body.email.toLowerCase().trim(),
      password: body.password,
      email_confirm: true,
      user_metadata: { full_name: body.name.trim() },
    });
    if (createErr || !created.user) {
      const status = createErr?.message.toLowerCase().includes("already") ? 409 : 400;
      return NextResponse.json(
        { error: createErr?.message ?? "Supabase signup failed." },
        { status }
      );
    }

    const user = await db.createUser({
      id: created.user.id,
      email: body.email,
      name: body.name,
      password_hash: null,
      auth_provider: "supabase_email",
    });

    const { data: signedIn, error: signInErr } = await anonClient.auth.signInWithPassword({
      email: body.email.toLowerCase().trim(),
      password: body.password,
    });
    if (signInErr || !signedIn.session) {
      return NextResponse.json(
        { error: signInErr?.message ?? "Account created, please sign in." },
        { status: 201 }
      );
    }

    await setSupabaseSessionCookie(
      signedIn.session.access_token,
      signedIn.session.expires_in ?? 3600,
      signedIn.session.refresh_token
    );

    const workspace = await db.createWorkspace({
      name: workspaceName,
      slug: slugifyWorkspaceName(workspaceName),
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

    return NextResponse.json(
      {
        user: { id: user.id, email: user.email, name: user.name },
        workspace,
        token: signedIn.session.access_token,
      },
      { status: 201 }
    );
  }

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

  const workspace = await db.createWorkspace({
    name: workspaceName,
    slug: slugifyWorkspaceName(workspaceName),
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
