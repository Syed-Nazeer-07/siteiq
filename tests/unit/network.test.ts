import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decodeEntities, inspectPage, internalLinks, normalizeInputUrl, scoreItems } from "@/lib/quick-check";
import { getEgressProxyUrl } from "@/lib/security/egress-proxy";
import { safeFetch } from "@/lib/security/safe-fetch";
import { resolvePublicHost } from "@/lib/security/url-validator";

let server: http.Server;
let port = 0;
let secretHits = 0;

beforeAll(async () => {
  // Only 127.0.0.1 is trusted; "localhost" stands in for an internal address.
  process.env.SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS = "127.0.0.1";
  server = http.createServer((req, res) => {
    if (req.url === "/to-private") {
      res.writeHead(302, { location: `http://localhost:${port}/secret` }).end();
    } else if (req.url === "/to-metadata") {
      res.writeHead(302, { location: "http://169.254.169.254/latest/meta-data/" }).end();
    } else if (req.url === "/gzip-head") {
      res.writeHead(200, { "content-encoding": "gzip" }).end();
    } else {
      if (req.url === "/secret") secretHits += 1;
      res.writeHead(200).end("hello");
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(() => {
  delete process.env.SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS;
  server.close();
});

const viaProxy = async (target: string) => {
  const proxy = new URL(await getEgressProxyUrl());
  return new Promise<number>((resolve, reject) => {
    http
      .get({ host: proxy.hostname, port: proxy.port, path: target }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      })
      .on("error", reject);
  });
};

describe("outbound network policy", () => {
  it("refuses private and reserved hosts", async () => {
    for (const host of ["localhost", "10.0.0.5", "169.254.169.254", "[::1]", "db.internal"]) {
      await expect(resolvePublicHost(host)).rejects.toThrow();
    }
  });

  it("re-checks every redirect hop", async () => {
    await expect(safeFetch(`http://127.0.0.1:${port}/to-private`)).rejects.toThrow();
    await expect(safeFetch(`http://127.0.0.1:${port}/to-metadata`)).rejects.toThrow();
    expect(secretHits).toBe(0);
  });

  it("handles a HEAD reply that claims to be compressed", async () => {
    const res = await safeFetch(`http://127.0.0.1:${port}/gzip-head`, { method: "HEAD" });
    expect(res.status).toBe(200);
  });

  it("applies the same rule inside the browser proxy", async () => {
    expect(await viaProxy(`http://127.0.0.1:${port}/`)).toBe(200);
    expect(await viaProxy(`http://localhost:${port}/secret`)).toBe(403);
    expect(secretHits).toBe(0);
  });
});

describe("free site check", () => {
  const page = (body: string, headers: Record<string, string> = {}) =>
    inspectPage({ status: 200, finalUrl: "https://a.example/", redirects: [], headers, body, ms: 100 });

  it("reports missing basics and passes a complete page", () => {
    const bare = page('<html><body><img src="x.png"></body></html>');
    const failed = bare.filter((i) => i.status === "fail").map((i) => i.id);
    expect(failed).toEqual(expect.arrayContaining(["title", "viewport"]));

    const full = page(
      '<html lang="en"><head><title>Hi</title><meta name="viewport" content="width=device-width">' +
        '<meta name="description" content="d"><meta property="og:image" content="/i.png"></head>' +
        '<body><h1>Hi</h1><img src="x.png" alt=""></body></html>',
      { "strict-transport-security": "max-age=1", "content-security-policy": "frame-ancestors 'none'" }
    );
    expect(full.filter((i) => i.status !== "pass")).toEqual([]);
    expect(scoreItems(full)).toBe(100);
  });

  it("samples only same-origin links", () => {
    const html = '<a href="/a">a</a><a href="/a#x">a</a><a href="https://other.example/">o</a><a href="mailto:a@b.c">m</a>';
    expect(internalLinks(html, "https://a.example/")).toEqual(["https://a.example/a"]);
  });

  it("tidies input and entities", () => {
    expect(normalizeInputUrl(" example.com ")).toBe("https://example.com");
    expect(decodeEntities("world&#39;s &amp; more")).toBe("world's & more");
  });
});
