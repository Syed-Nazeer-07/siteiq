import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { generateSessionToken, hashPassword, hashToken } from "@/lib/auth/crypto";
import { getDb, isSupabaseConfigured } from "@/lib/db";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getMissingConfig, SETUP_MESSAGE } from "@/lib/config";

const RequestResetSchema = z.object({
  email: z.string().email(),
});

const ConfirmResetSchema = z.object({
  token: z.string().min(10),
  newPassword: z.string().min(8).max(128),
});

export async function POST(req: Request) {
  if (getMissingConfig().length > 0) {
    return NextResponse.json({ error: SETUP_MESSAGE }, { status: 503 });
  }
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  const rl = await checkRateLimit(`reset:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many password reset requests." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: z.infer<typeof RequestResetSchema>;
  try {
    body = RequestResetSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Valid email required." }, { status: 400 });
  }

  if (isSupabaseConfigured()) {
    const client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false } }
    );
    const origin = new URL(req.url).origin;
    await client.auth.resetPasswordForEmail(body.email, {
      redirectTo: `${origin}/auth?mode=reset`,
    });
    return NextResponse.json({
      ok: true,
      message: "If an account exists for that email, a recovery link has been sent.",
    });
  }

  const db = getDb();
  const user = await db.getUserByEmail(body.email);
  if (!user) {
    return NextResponse.json({
      ok: true,
      message: "If an account exists for that email, a reset token has been generated.",
    });
  }

  const rawToken = generateSessionToken();
  await db.createPasswordResetToken({
    user_id: user.id,
    token_hash: hashToken(rawToken),
    expires_at: new Date(Date.now() + 3600_000).toISOString(),
  });

  return NextResponse.json({
    ok: true,
    message: "Password reset requested.",
    ...(process.env.NODE_ENV !== "production" ? { devResetToken: rawToken } : {}),
  });
}

export async function PUT(req: Request) {
  let body: z.infer<typeof ConfirmResetSchema>;
  try {
    body = ConfirmResetSchema.parse(await req.json());
  } catch {
    return NextResponse.json(
      { error: "Valid token and password (8+ chars) required." },
      { status: 400 }
    );
  }

  const db = getDb();
  const userId = await db.consumePasswordResetToken(hashToken(body.token));
  if (!userId) {
    return NextResponse.json({ error: "Reset token is invalid or expired." }, { status: 400 });
  }

  await db.updateUser(userId, { password_hash: await hashPassword(body.newPassword) });
  return NextResponse.json({ ok: true });
}
