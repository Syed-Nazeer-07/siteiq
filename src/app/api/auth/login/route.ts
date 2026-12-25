import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { verifyPassword } from "@/lib/auth/crypto";
import {
  createLocalSessionCookie,
  setActiveWorkspaceCookie,
  setSupabaseSessionCookie,
} from "@/lib/auth/session";
import { getDb, isSupabaseConfigured } from "@/lib/db";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getMissingConfig, SETUP_MESSAGE } from "@/lib/config";

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(req: Request) {
  if (getMissingConfig().length > 0) {
    return NextResponse.json({ error: SETUP_MESSAGE }, { status: 503 });
  }
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  const rl = await checkRateLimit(`login:${ip}`, 25, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts" },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: z.infer<typeof LoginSchema>;
  try {
    body = LoginSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
  }

  const db = getDb();

  if (isSupabaseConfigured()) {
    const anonClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );
    const { data, error } = await anonClient.auth.signInWithPassword({
      email: body.email.toLowerCase().trim(),
      password: body.password,
    });
    if (error || !data.user || !data.session) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    let user = await db.getUserById(data.user.id);
    if (!user) {
      user = await db.createUser({
        id: data.user.id,
        email: data.user.email ?? body.email,
        name:
          (data.user.user_metadata?.full_name as string | undefined) ||
          body.email.split("@")[0] ||
          "User",
        password_hash: null,
        auth_provider: "supabase_email",
      });
    }

    await setSupabaseSessionCookie(
      data.session.access_token,
      data.session.expires_in ?? 3600,
      data.session.refresh_token
    );
    const workspaces = await db.listWorkspacesForUser(user.id);
    if (workspaces[0]) {
      await setActiveWorkspaceCookie(workspaces[0].id);
    }

    return NextResponse.json({
      user: { id: user.id, email: user.email, name: user.name },
      workspaces,
      token: data.session.access_token,
    });
  }

  const user = await db.getUserByEmail(body.email);
  if (!user || !(await verifyPassword(body.password, user.password_hash))) {
    return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
  }

  const { token } = await createLocalSessionCookie(
    user.id,
    req.headers.get("user-agent") ?? ""
  );
  const workspaces = await db.listWorkspacesForUser(user.id);
  if (workspaces[0]) {
    await setActiveWorkspaceCookie(workspaces[0].id);
  }

  return NextResponse.json({
    user: { id: user.id, email: user.email, name: user.name },
    workspaces,
    token,
  });
}
