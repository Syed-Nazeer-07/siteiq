import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findCachedChromiumExecutable } from "@/lib/browser/playwright-provider";

const server = http.createServer((req, res) => {
  const dead = req.url === "/broken" ? `<button>&lt;script&gt;alert(1)&lt;/script&gt;</button>` : "";
  res.writeHead(200, { "Content-Type": "text/html" }).end(
    `<!doctype html><html lang="en"><head><title>T</title><meta name="viewport" content="width=device-width">` +
      `<link rel="icon" href="data:,"></head><body><main><h1>Home</h1>${dead}</main></body></html>`
  );
});

describe.skipIf(!findCachedChromiumExecutable())("the siteiq command", () => {
  const out = mkdtempSync(path.join(tmpdir(), "siteiq-report-"));
  let base = "";

  beforeAll(async () => {
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    base = `127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterAll(() => {
    server.close();
    rmSync(out, { recursive: true, force: true });
  });

  const siteiq = async (...args: string[]) =>
    promisify(execFile)(process.execPath, ["--import", "tsx", "src/cli/main.ts", ...args, "--out", out], {
      timeout: 90_000,
    }).then(
      ({ stdout, stderr }) => ({ code: 0, stdout, stderr }),
      (err: { code: number; stdout: string; stderr: string }) => err
    );
  const spec = () => existsSync(path.join(out, "siteiq.spec.ts"));

  it("exits 1 with a report and a test when something is broken, and 0 once it is not", async () => {
    const broken = await siteiq(`${base}/broken`);
    expect(broken.code).toBe(1);
    expect(broken.stdout).toContain("Failed: 1 problem");
    const report = readFileSync(path.join(out, "report.html"), "utf8");
    // The button's name is text from the site, so it must not arrive as markup.
    expect(report).not.toContain("<script>");
    expect(report).toContain("data:image/");
    expect(spec()).toBe(true);

    const fine = await siteiq(base);
    expect(fine.stdout).toContain("Passed: 0 problems");
    expect(fine.code).toBe(0);
    expect(spec()).toBe(false);
  }, 200_000);

  it("exits 2 when the site cannot be loaded", async () => {
    const result = await siteiq("127.0.0.1:1");
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("Could not load");
  }, 100_000);
});
