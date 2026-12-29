import dns from "node:dns/promises";
import http from "node:http";
import net from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getEgressProxyUrl } from "@/lib/security/egress-proxy";

const server = http.createServer((_req, res) => res.end("reached"));

describe("the browser's safety proxy", () => {
  let port = 0;

  beforeAll(async () => {
    process.env.SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS = "two-addresses.test";
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    port = (server.address() as net.AddressInfo).port;
  });

  afterAll(() => {
    vi.restoreAllMocks();
    server.close();
  });

  it("tries the next address when the first one does not answer", async () => {
    // Nothing listens on the first; the second is the server above.
    vi.spyOn(dns, "lookup").mockResolvedValue([
      { address: "127.0.0.2", family: 4 },
      { address: "127.0.0.1", family: 4 },
    ] as never);
    const proxy = new URL(await getEgressProxyUrl());

    const status = await new Promise<string>((resolve) => {
      const socket = net.connect(Number(proxy.port), proxy.hostname, () =>
        socket.write(`CONNECT two-addresses.test:${port} HTTP/1.1\r\nHost: two-addresses.test:${port}\r\n\r\n`)
      );
      socket.once("data", (data) => {
        resolve(data.toString().split("\r\n")[0]!);
        socket.destroy();
      });
    });
    expect(status).toBe("HTTP/1.1 200 Connection Established");
  }, 20_000);
});
