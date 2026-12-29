/** Runs the engine the way `npm run worker` does (under tsx) and prints what it recorded, as JSON. */
import { mkdtempSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { PlaywrightBrowserProvider } from "@/lib/browser/playwright-provider";
import { getDb } from "@/lib/db";

const server = http.createServer((_req, res) => {
  res.writeHead(200, { "Content-Type": "text/html" }).end(
    `<!doctype html><html lang="en"><title>Worker</title><h1>Join</h1><button>Sign up</button>` +
      `<button onclick="this.after('Menu')">Open menu</button>`
  );
});

async function main() {
  const dir = mkdtempSync(path.join(tmpdir(), "siteiq-worker-"));
  Object.assign(process.env, {
    SITEIQ_FORCE_LOCAL_DB: "1",
    SITEIQ_DB_PATH: path.join(dir, "db.sqlite"),
    SITEIQ_STORAGE_DIR: path.join(dir, "storage"),
    SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS: "127.0.0.1",
    SITEIQ_AI_PROVIDER: "deterministic",
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;

  const db = getDb();
  const user = await db.createUser({ email: "worker@example.test", name: "W", password_hash: null });
  const ws = await db.createWorkspace({ name: "W", slug: "w", owner_id: user.id });
  const project = await db.createProject({ workspace_id: ws.id, name: "P" });
  const website = await db.createWebsite({
    workspace_id: ws.id,
    project_id: project.id,
    name: "Fixture",
    url,
    is_authorized: true,
    ownership_confirmed: true,
  });

  const provider = new PlaywrightBrowserProvider();
  const steps: Record<string, string[]> = {};
  for (const [mode, nl_prompt] of [["auto"], ["nl", "click Open menu"]] as const) {
    const run = await db.createTestRun({
      workspace_id: ws.id,
      project_id: project.id,
      website_id: website.id,
      mode,
      nl_prompt,
      target_url: url,
    });
    await provider.executeTestRun({ run, website, testCases: [] });
    steps[mode] = (await db.listExecutionSteps(ws.id, run.id)).map((s) => `${s.action} ${s.status}: ${s.detail}`);
  }
  console.log(JSON.stringify(steps));
  server.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
