import { NextResponse } from "next/server";
import { z } from "zod";
import { hashPassword } from "@/lib/auth/crypto";
import { getAuthContext } from "@/lib/auth/session";
import { getDb, isSupabaseConfigured } from "@/lib/db";

export async function GET(req: Request) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  return NextResponse.json({
    ...auth,
    authMode: isSupabaseConfigured() ? "supabase" : "local",
  });
}

const UpdateProfileSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  newPassword: z.string().min(8).max(128).optional(),
});

export async function PATCH(req: Request) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  let body: z.infer<typeof UpdateProfileSchema>;
  try {
    body = UpdateProfileSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid profile payload" }, { status: 400 });
  }

  const patch: { name?: string; password_hash?: string } = {};
  if (body.name) patch.name = body.name;
  if (body.newPassword) patch.password_hash = await hashPassword(body.newPassword);

  const updated = await getDb().updateUser(auth.user.id, patch);
  if (!updated) return NextResponse.json({ error: "User not found" }, { status: 404 });
  const { password_hash: _pw, ...safe } = updated;
  return NextResponse.json({ user: safe });
}
