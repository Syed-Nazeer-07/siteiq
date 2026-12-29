import http from "node:http";
import { chromium, type Browser, type BrowserContext } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findCachedChromiumExecutable } from "@/lib/browser/playwright-provider";
import { checkLink } from "@/lib/browser/run-helpers";

const server = http.createServer((req, res) => {
  const head = req.method === "HEAD";
  if (req.url === "/big") {
    // Headers come at once; the body never finishes, like a very large download.
    res.writeHead(200, { "Content-Length": "200000000" });
    if (head) res.end();
    else res.write("x");
  } else if (req.url === "/moved") {
    res.writeHead(302, { Location: "/big" }).end();
  } else if (req.url === "/no-head") {
    if (head) res.writeHead(405).end();
    else res.writeHead(req.headers.range ? 206 : 200).end("x");
  } else if (req.url === "/inward") {
    res.writeHead(302, { Location: "http://169.254.169.254/latest" }).end();
  } else if (req.url === "/loop") {
    res.writeHead(302, { Location: "/loop" }).end();
  } else {
    res.writeHead(404).end();
  }
});

describe.skipIf(!findCachedChromiumExecutable())("checking a link", () => {
  let browser: Browser;
  let context: BrowserContext;
  let base = "";

  beforeAll(async () => {
    process.env.SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS = "127.0.0.1";
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    browser = await chromium.launch({ executablePath: findCachedChromiumExecutable() });
    context = await browser.newContext();
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
    server.closeAllConnections();
    server.close();
  });

  it.each([
    ["a large download", "/big"],
    ["a redirect to one", "/moved"],
    ["a server that refuses HEAD", "/no-head"],
  ])("does not call %s broken", async (_name, path) => {
    const result = await checkLink(context, base + path);
    expect(result && "status" in result && result.status).toBeLessThan(400);
  }, 30_000);

  it("still reports a missing page", async () => {
    expect(await checkLink(context, `${base}/gone`)).toEqual({ status: 404 });
  });

  it("does not follow a redirect to a private address", async () => {
    expect(await checkLink(context, `${base}/inward`)).toBeNull();
  });

  it("gives a one-line reason, without the request log", async () => {
    expect(await checkLink(context, `${base}/loop`)).toEqual({ error: "it redirected more than 5 times" });
  });
});
