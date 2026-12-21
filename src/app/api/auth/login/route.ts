import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyPassword } from "@/lib/auth/crypto";
import { createLocalSessionCookie, setActiveWorkspaceCookie } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { checkRateLimit } from "@/lib/security/rate-limit";

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  const rl = checkRateLimit(`login:${ip}`, 25, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many login attempts" }, { status: 429 });
  }

  let body: z.infer<typeof LoginSchema>;
  try {
    body = LoginSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
  }

  const db = getDb();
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
