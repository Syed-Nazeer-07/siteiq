import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { SiteIQDatabase } from "@/lib/db/interface";
import { SqliteSiteIQDatabase } from "@/lib/db/sqlite-adapter";
import { SupabaseSiteIQDatabase } from "@/lib/db/supabase-adapter";
import { dueCutoff } from "@/lib/monitoring/schedule";

/*
 * The same expectations for the database used in development (SQLite) and the one used in
 * production (Supabase). The Supabase half runs when a local Supabase is given:
 *   SITEIQ_CONTRACT_SUPABASE_URL=http://127.0.0.1:54321
 *   SITEIQ_CONTRACT_SUPABASE_KEY=<its service role key>
 */
const url = process.env.SITEIQ_CONTRACT_SUPABASE_URL;
const key = process.env.SITEIQ_CONTRACT_SUPABASE_KEY;

// The test writes rows and takes queued work, so it must never reach a hosted project.
if (url && !["127.0.0.1", "localhost"].includes(new URL(url).hostname)) {
  throw new Error("SITEIQ_CONTRACT_SUPABASE_URL must point at a local Supabase.");
}

const adapters: Array<[string, () => SiteIQDatabase]> = [
  [
    "sqlite",
    () => {
      process.env.SITEIQ_DB_PATH = path.join(mkdtempSync(path.join(tmpdir(), "siteiq-contract-")), "db.sqlite");
      return new SqliteSiteIQDatabase();
    },
  ],
];
if (url && key) adapters.push(["supabase", () => new SupabaseSiteIQDatabase(url, key)]);

describe.each(adapters)("the %s database", (_name, open) => {
  let db: SiteIQDatabase;
  let site: { workspaceId: string; projectId: string; websiteId: string };
  let userId: string;

  beforeAll(async () => {
    db = open();
    const tag = randomUUID().slice(0, 8);
    const user = await db.createUser({
      email: `${tag}@example.test`, name: "Contract", password_hash: null, auth_provider: "email",
    });
    userId = user.id;
    const workspace = await db.createWorkspace({ name: tag, slug: tag, owner_id: user.id });
    const project = await db.createProject({ workspace_id: workspace.id, name: tag });
    const website = await db.createWebsite({
      workspace_id: workspace.id, project_id: project.id, name: tag, url: "https://example.com/",
      is_authorized: true, ownership_confirmed: true,
    });
    site = { workspaceId: workspace.id, projectId: project.id, websiteId: website.id };
  });

  it("lists the workspace for its owner only", async () => {
    const mine = await db.listWorkspacesForUser(userId);
    expect(mine.map((workspace) => [workspace.id, workspace.role])).toEqual([[site.workspaceId, "owner"]]);
    expect(await db.listWorkspacesForUser(randomUUID())).toEqual([]);
  });

  it("keeps a website inside its workspace", async () => {
    expect((await db.getWebsite(site.workspaceId, site.websiteId))?.url).toBe("https://example.com/");
    expect(await db.getWebsite(randomUUID(), site.websiteId)).toBeNull();
  });

  it("gives each queued test run to one worker", async () => {
    const queue = () =>
      db.createTestRun({
        workspace_id: site.workspaceId, project_id: site.projectId, website_id: site.websiteId,
        triggered_by: userId, mode: "auto", target_url: "https://example.com/",
      });
    const queued = [(await queue()).id, (await queue()).id];

    const claims = await Promise.all(["a", "b", "c"].map((worker) => db.claimNextQueuedTestRun(worker, 60)));
    const taken = claims.filter((run) => run !== null);

    expect(taken.map((run) => run.id).sort()).toEqual([...queued].sort());
    expect(taken.every((run) => run.status === "running")).toBe(true);
  });

  it("gives each due monitor to one caller, the longest waiting first", async () => {
    const add = async (name: string, dueInMinutes: number) => {
      const monitor = await db.createMonitoringConfig({
        workspace_id: site.workspaceId, website_id: site.websiteId, name, check_type: "uptime", frequency_minutes: 15,
      });
      await db.updateMonitoringConfig(site.workspaceId, monitor.id, {
        next_check_at: new Date(Date.now() + dueInMinutes * 60_000).toISOString(),
      });
    };
    await add("recent", -1);
    await add("oldest", -60);
    await add("later", 30);

    const first = await db.claimDueMonitoringConfig(dueCutoff());
    const rest = await Promise.all([1, 2, 3].map(() => db.claimDueMonitoringConfig(dueCutoff())));

    expect(first?.name).toBe("oldest");
    expect(rest.filter((monitor) => monitor !== null).map((monitor) => monitor.name)).toEqual(["recent"]);
  });

  it("refuses requests over the rate limit", async () => {
    const bucket = `contract:${randomUUID()}`;
    const results = [];
    for (let i = 0; i < 3; i += 1) results.push(await db.checkDbRateLimit(bucket, 2, 60_000));
    expect(results.map((result) => result.allowed)).toEqual([true, true, false]);
  });
});
