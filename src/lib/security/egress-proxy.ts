import http from "node:http";
import net from "node:net";
import type { Duplex } from "node:stream";
import { resolvePublicHost } from "./url-validator";

/**
 * Local forward proxy that every test browser is routed through. It resolves each
 * host itself and connects to the checked address, so redirects, subresources,
 * websockets and DNS rebinding all pass through the same SSRF rule.
 */
function createEgressProxy(): http.Server {
  const server = http.createServer(async (req, res) => {
    try {
      const target = new URL(req.url ?? "");
      if (target.protocol !== "http:") throw new Error("Unsupported protocol");
      const address = await resolvePublicHost(target.hostname);
      const upstream = http.request(
        {
          host: address,
          port: target.port || 80,
          method: req.method,
          path: `${target.pathname}${target.search}`,
          headers: { ...req.headers, host: target.host },
        },
        (reply) => {
          res.writeHead(reply.statusCode ?? 502, reply.headers);
          reply.pipe(res);
        }
      );
      upstream.on("error", () => res.destroy());
      req.pipe(upstream);
    } catch {
      res.writeHead(403, { "content-type": "text/plain" });
      res.end("Blocked by SiteIQ network policy");
    }
  });

  server.on("connect", async (req, client: Duplex, head: Buffer) => {
    client.on("error", () => client.destroy());
    try {
      const target = new URL(`http://${req.url}`);
      const address = await resolvePublicHost(target.hostname);
      const upstream = net.connect(Number(target.port || 80), address, () => {
        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        upstream.write(head);
        upstream.pipe(client);
        client.pipe(upstream);
      });
      upstream.on("error", () => client.destroy());
      client.on("close", () => upstream.destroy());
    } catch {
      client.end("HTTP/1.1 403 Forbidden\r\n\r\n");
    }
  });

  return server;
}

let proxyUrl: Promise<string> | null = null;

export function getEgressProxyUrl(): Promise<string> {
  proxyUrl ??= new Promise((resolve, reject) => {
    const server = createEgressProxy();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.unref();
      const { port } = server.address() as net.AddressInfo;
      resolve(`http://127.0.0.1:${port}`);
    });
  });
  return proxyUrl;
}
