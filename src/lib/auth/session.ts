import { cookies, headers } from "next/headers";
import { createClient } from "@supabase/supabase-js";
import { getDb, isSupabaseConfigured, type UserRecord, type WorkspaceRecord, type WorkspaceRole } from "@/lib/db";
import { generateSessionToken, hashToken } from "./crypto";

export const SESSION_COOKIE_NAME = "siteiq_session";
export const WORKSPACE_COOKIE_NAME = "siteiq_workspace";
const SESSION_TTL_DAYS = 14;

export interface AuthenticatedContext {
  user: Omit<UserRecord, "password_hash">;
  workspaces: Array<WorkspaceRecord & { role: WorkspaceRole }>;
  activeWorkspace: (WorkspaceRecord & { role: WorkspaceRole }) | null;
}

function sanitizeUser(u: UserRecord): Omit<UserRecord, "password_hash"> {
  const { password_hash: _pw, ...safe } = u;
  return safe;
}

export async function createLocalSessionCookie(
  userId: string,
  userAgent = ""
): Promise<{ token: string; expiresAt: string }> {
  const db = getDb();
  const token = generateSessionToken();
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86_400_000).toISOString();
  await db.createSession({
    user_id: userId,
    token_hash: tokenHash,
    expires_at: expiresAt,
    user_agent: userAgent,
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production" && (process.env.NEXT_PUBLIC_APP_URL ?? "").startsWith("https://"),
    expires: new Date(expiresAt),
  });

  return { token, expiresAt };
}

export async function setSupabaseSessionCookie(
  accessToken: string,
  expiresInSeconds = 3600
): Promise<void> {
  const cookieStore = await cookies();
  const expiresAt = new Date(Date.now() + expiresInSeconds * 1000);
  cookieStore.set(SESSION_COOKIE_NAME, accessToken, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure:
      process.env.NODE_ENV === "production" &&
      (process.env.NEXT_PUBLIC_APP_URL ?? "").startsWith("https://"),
    expires: expiresAt,
  });
}

export async function setActiveWorkspaceCookie(workspaceId: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(WORKSPACE_COOKIE_NAME, workspaceId, {
    httpOnly: false,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearSessionCookies(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (token && !isSupabaseConfigured()) {
    await getDb().deleteSessionByTokenHash(hashToken(token));
  }
  cookieStore.delete(SESSION_COOKIE_NAME);
  cookieStore.delete(WORKSPACE_COOKIE_NAME);
}

export async function getAuthContext(req?: Request): Promise<AuthenticatedContext | null> {
  const db = getDb();
  let token: string | undefined;
  let workspaceHint: string | undefined;

  if (req) {
    const authHeader = req.headers.get("authorization");
    if (authHeader?.toLowerCase().startsWith("bearer ")) {
      token = authHeader.slice(7).trim();
    }
    workspaceHint = req.headers.get("x-workspace-id") ?? undefined;
  }

  if (!token || !workspaceHint) {
    try {
      const cookieStore = await cookies();
      if (!token) token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
      if (!workspaceHint) workspaceHint = cookieStore.get(WORKSPACE_COOKIE_NAME)?.value;
    } catch {
      const hdrs = await headers();
      const authHeader = hdrs.get("authorization");
      if (!token && authHeader?.toLowerCase().startsWith("bearer ")) {
        token = authHeader.slice(7).trim();
      }
      if (!workspaceHint) workspaceHint = hdrs.get("x-workspace-id") ?? undefined;
    }
  }

  if (!token) return null;

  let user: UserRecord | null = null;

  if (isSupabaseConfigured()) {
    const client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false } }
    );
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) return null;
    user = await db.getUserById(data.user.id);
    if (!user && data.user.email) {
      user = await db.createUser({
        id: data.user.id,
        email: data.user.email,
        name:
          (data.user.user_metadata?.full_name as string | undefined) ||
          data.user.email.split("@")[0] ||
          "User",
        password_hash: null,
        auth_provider: (data.user.app_metadata?.provider as string | undefined) || "email",
      });
    }
  } else {
    const session = await db.getSessionByTokenHash(hashToken(token));
    if (!session) return null;
    if (new Date(session.expires_at).getTime() <= Date.now()) {
      await db.deleteSessionByTokenHash(session.token_hash);
      return null;
    }
    user = await db.getUserById(session.user_id);
  }

  if (!user) return null;

  const workspaces = await db.listWorkspacesForUser(user.id);
  const activeWorkspace =
    workspaces.find((w) => w.id === workspaceHint) ?? workspaces[0] ?? null;

  return {
    user: sanitizeUser(user),
    workspaces,
    activeWorkspace,
  };
}
