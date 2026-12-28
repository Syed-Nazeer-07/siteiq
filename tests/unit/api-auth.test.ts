import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { POST as createCompetitor } from "@/app/api/competitors/route";
import { POST as createMonitor } from "@/app/api/monitoring/route";
import { POST as createReport } from "@/app/api/reports/route";
import { POST as createRun } from "@/app/api/runs/route";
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
  it("will not attach another workspace's projects or saved tests", async () => {
    const db = getDb();
    const theirs = await db.createProject({ workspace_id: bob.workspaceId, name: "Theirs" });
    const theirSite = await db.createWebsite({
      workspace_id: bob.workspaceId, project_id: theirs.id, name: "Theirs", url: "https://example.com/",
      is_authorized: true, ownership_confirmed: true,
    });
    const theirSuite = await db.createTestSuite({
      workspace_id: bob.workspaceId, project_id: theirs.id, website_id: theirSite.id, name: "Theirs", mode: "custom",
    });
    const mine = await db.createProject({ workspace_id: alice.workspaceId, name: "Mine" });
    const mySite = await db.createWebsite({
      workspace_id: alice.workspaceId, project_id: mine.id, name: "Mine", url: "https://example.com/",
      is_authorized: true, ownership_confirmed: true,
    });
    const send = (body: unknown) =>
      new Request("http://app.test/api", {
        method: "POST",
        headers: { authorization: `Bearer ${alice.token}`, "x-workspace-id": alice.workspaceId },
        body: JSON.stringify(body),
      });

    const responses = await Promise.all([
      createRun(send({ websiteId: theirSite.id })),
      createRun(send({ websiteId: mySite.id, suiteId: theirSuite.id })),
      createMonitor(send({ websiteId: mySite.id, suiteId: theirSuite.id, name: "Watch", checkType: "uptime" })),
      createCompetitor(send({ projectId: theirs.id, name: "Rival", url: "https://93.184.215.14/" })),
      createReport(send({ projectId: theirs.id, title: "Report" })),
    ]);
    expect(responses.map((r) => r.status)).toEqual([404, 404, 404, 404, 404]);
  });
});
