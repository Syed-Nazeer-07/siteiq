import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { generateSessionToken, hashPassword, hashToken } from "@/lib/auth/crypto";
import { getDb, isSupabaseConfigured } from "@/lib/db";
import { clearSessionCookies } from "@/lib/auth/session";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getMissingConfig, SETUP_MESSAGE } from "@/lib/config";

const RequestResetSchema = z.object({
  email: z.string().email(),
});

const ConfirmResetSchema = z.object({
  /** Local mode: the one-time code. Supabase mode: the access token from the emailed link. */
  token: z.string().min(10).max(4000),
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
    const { error } = await client.auth.resetPasswordForEmail(body.email, {
      redirectTo: `${origin}/auth?mode=reset`,
    });
    // A send limit applies to everyone, so reporting it reveals nothing about the account.
    if (error?.status === 429) {
      return NextResponse.json(
        { error: "Too many reset emails have been sent. Try again in an hour." },
        { status: 429 }
      );
    }
    if (error) console.error("[auth] Reset email failed:", error.message);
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
  if (getMissingConfig().length > 0) {
    return NextResponse.json({ error: SETUP_MESSAGE }, { status: 503 });
  }
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  const rl = await checkRateLimit(`reset-confirm:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many attempts. Try again in a minute." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }
  let body: z.infer<typeof ConfirmResetSchema>;
  try {
    body = ConfirmResetSchema.parse(await req.json());
  } catch {
    return NextResponse.json(
      { error: "Use a password of at least 8 characters." },
      { status: 400 }
    );
  }

  if (isSupabaseConfigured()) {
    const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`;
    const headers = {
      apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      Authorization: `Bearer ${body.token}`,
      "Content-Type": "application/json",
    };
    const res = await fetch(`${base}/user`, {
      method: "PUT",
      headers,
      body: JSON.stringify({ password: body.newPassword }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { msg?: string };
      const expired = res.status === 401 || res.status === 403;
      return NextResponse.json(
        { error: expired ? "That reset link has expired. Send a new one." : (data.msg ?? "Password update failed.") },
        { status: 400 }
      );
    }
    await fetch(`${base}/logout?scope=global`, { method: "POST", headers }).catch(() => {});
    await clearSessionCookies();
    return NextResponse.json({ ok: true });
  }

  const db = getDb();
  const userId = await db.consumePasswordResetToken(hashToken(body.token));
  if (!userId) {
    return NextResponse.json({ error: "Reset token is invalid or expired." }, { status: 400 });
  }

  await db.updateUser(userId, { password_hash: await hashPassword(body.newPassword) });
  return NextResponse.json({ ok: true });
}
