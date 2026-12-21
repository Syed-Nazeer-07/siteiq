import { NextResponse } from "next/server";
import { z } from "zod";
import { generateSessionToken, hashPassword, hashToken } from "@/lib/auth/crypto";
import { getDb, isSupabaseConfigured } from "@/lib/db";

const RequestResetSchema = z.object({
  email: z.string().email(),
});

const ConfirmResetSchema = z.object({
  token: z.string().min(10),
  newPassword: z.string().min(8).max(128),
});

export async function POST(req: Request) {
  if (isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Use Supabase Auth resetPasswordForEmail in Supabase mode." },
      { status: 400 }
    );
  }

  let body: z.infer<typeof RequestResetSchema>;
  try {
    body = RequestResetSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Valid email required." }, { status: 400 });
  }

  const db = getDb();
  const user = await db.getUserByEmail(body.email);
  if (!user) {
    // Do not leak email existence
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

  // In local dev mode without SMTP, return devResetToken only outside production so tests & local users can complete recovery without external email.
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
    return NextResponse.json({ error: "Valid token and password (8+ chars) required." }, { status: 400 });
  }

  const db = getDb();
  const userId = await db.consumePasswordResetToken(hashToken(body.token));
  if (!userId) {
    return NextResponse.json({ error: "Reset token is invalid or expired." }, { status: 400 });
  }

  await db.updateUser(userId, { password_hash: await hashPassword(body.newPassword) });
  return NextResponse.json({ ok: true });
}
