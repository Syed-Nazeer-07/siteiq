import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { requireApiAuth } from "@/lib/auth/guards";
import { generateSessionToken, hashToken } from "@/lib/auth/crypto";
import { getDb, resetDbForTests } from "@/lib/db";

/** Signs a new user up in a throwaway database and returns their token and workspace. */
async function account(email: string) {
  const db = getDb();
  const user = await db.createUser({ email, name: "Test", password_hash: null, auth_provider: "email" });
  const workspace = await db.createWorkspace({ name: email, slug: email.split("@")[0]!, owner_id: user.id });
  const token = generateSessionToken();
  await db.createSession({
    user_id: user.id,
    token_hash: hashToken(token),
    expires_at: new Date(Date.now() + 60_000).toISOString(),
    user_agent: "test",
  });
  return { token, workspaceId: workspace.id };
}

const request = (token: string, workspaceId: string) =>
  new Request("http://app.test/api", { headers: { authorization: `Bearer ${token}`, "x-workspace-id": workspaceId } });

describe("workspace access", () => {
  let alice: Awaited<ReturnType<typeof account>>;
  let bob: Awaited<ReturnType<typeof account>>;

  beforeAll(async () => {
    process.env.SITEIQ_FORCE_LOCAL_DB = "1";
    process.env.SITEIQ_DB_PATH = path.join(mkdtempSync(path.join(tmpdir(), "siteiq-auth-")), "db.sqlite");
    resetDbForTests();
    alice = await account("alice@example.test");
    bob = await account("bob@example.test");
  });

  it("lets owners into their own workspace", async () => {
    const result = await requireApiAuth(request(alice.token, alice.workspaceId), { minRole: "owner" });
    expect(result.ok && result.role).toBe("owner");
  });

  it("refuses someone else's workspace", async () => {
    const result = await requireApiAuth(request(alice.token, bob.workspaceId));
    expect(!result.ok && result.response.status).toBe(403);
  });

  it("refuses a token that does not exist", async () => {
    const result = await requireApiAuth(request("x".repeat(40), alice.workspaceId));
    expect(!result.ok && result.response.status).toBe(401);
  });
});
