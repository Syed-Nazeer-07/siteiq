import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb, resetDbForTests } from "@/lib/db";
import { dueCutoff, MIN_MONITOR_MINUTES } from "@/lib/monitoring/schedule";

describe("taking due monitors", () => {
  let add: (name: string, dueInMinutes: number, everyMinutes?: number) => Promise<void>;

  beforeAll(async () => {
    process.env.SITEIQ_FORCE_LOCAL_DB = "1";
    process.env.SITEIQ_DB_PATH = path.join(mkdtempSync(path.join(tmpdir(), "siteiq-due-")), "db.sqlite");
    resetDbForTests();
    const db = getDb();
    const user = await db.createUser({ email: "due@example.test", name: "Test", password_hash: null, auth_provider: "email" });
    const workspace = await db.createWorkspace({ name: "Due", slug: "due", owner_id: user.id });
    const project = await db.createProject({ workspace_id: workspace.id, name: "Due" });
    const website = await db.createWebsite({
      workspace_id: workspace.id, project_id: project.id, name: "Due", url: "https://example.com/",
      is_authorized: true, ownership_confirmed: true,
    });
    add = async (name, dueInMinutes, everyMinutes = MIN_MONITOR_MINUTES) => {
      const monitor = await db.createMonitoringConfig({
        workspace_id: workspace.id, website_id: website.id, name, check_type: "uptime",
        frequency_minutes: everyMinutes,
      });
      await db.updateMonitoringConfig(workspace.id, monitor.id, {
        next_check_at: new Date(Date.now() + dueInMinutes * 60_000).toISOString(),
      });
    };
  });

  it("gives each due monitor to one caller only, the longest waiting first", async () => {
    await add("recent", -1);
    await add("oldest", -60);
    await add("almost due", 1);
    await add("later", 10);

    const db = getDb();
    const taken = await Promise.all(Array.from({ length: 5 }, () => db.claimDueMonitoringConfig(dueCutoff())));

    expect(taken.map((monitor) => monitor?.name ?? null)).toEqual(["oldest", "recent", "almost due", null, null]);
  });

  it("offers a monitor again soon if its check never records a result", async () => {
    const db = getDb();
    await add("weekly", -1, 10080);
    const taken = await db.claimDueMonitoringConfig(dueCutoff());
    expect(taken?.name).toBe("weekly");

    const held = await db.getMonitoringConfig(taken!.workspace_id, taken!.id);
    const minutes = (Date.parse(held!.next_check_at!) - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(MIN_MONITOR_MINUTES - 1);
    expect(minutes).toBeLessThanOrEqual(MIN_MONITOR_MINUTES);
  });
});
