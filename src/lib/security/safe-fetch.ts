import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";
import { pinnedConnection, validateUrlSyntax } from "./url-validator";

export interface SafeResponse {
  status: number;
  finalUrl: string;
  redirects: string[];
  headers: http.IncomingHttpHeaders;
  body: string;
  bytes: number;
  ms: number;
}

interface SafeFetchOptions {
  method?: "GET" | "HEAD";
  userAgent?: string;
  timeoutMs?: number;
  maxRedirects?: number;
  maxBytes?: number;
}

type Pinned = Awaited<ReturnType<typeof pinnedConnection>>;

function requestOnce(url: URL, pinned: Pinned, options: Required<SafeFetchOptions>, deadline: number) {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; buffer: Buffer }>(
    (resolve, reject) => {
      const transport = url.protocol === "https:" ? https : http;
      const hostname = url.hostname.replace(/^\[|\]$/g, "");
      const req = transport.request(
        {
          ...pinned,
          servername: net.isIP(hostname) ? undefined : hostname,
          port: url.port || (url.protocol === "https:" ? 443 : 80),
          method: options.method,
          path: `${url.pathname}${url.search}`,
          headers: {
            host: url.host,
            "user-agent": options.userAgent,
            accept: "text/html,application/xhtml+xml,*/*;q=0.8",
            "accept-encoding": "gzip, br",
          },
          signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
        },
        (res) => {
          // HEAD replies and redirects have no body to read, whatever their headers claim.
          const status = res.statusCode ?? 0;
          if (options.method === "HEAD" || (status >= 300 && status < 400)) {
            res.resume();
            resolve({ status, headers: res.headers, buffer: Buffer.alloc(0) });
            return;
          }
          const chunks: Buffer[] = [];
          let size = 0;
          const encoding = res.headers["content-encoding"];
          const stream =
            encoding === "gzip"
              ? res.pipe(zlib.createGunzip())
              : encoding === "br"
                ? res.pipe(zlib.createBrotliDecompress())
                : res;
          const finish = () =>
            resolve({ status: res.statusCode ?? 0, headers: res.headers, buffer: Buffer.concat(chunks) });
          stream.on("data", (chunk: Buffer) => {
            chunks.push(chunk);
            size += chunk.length;
            if (size >= options.maxBytes) {
              finish();
              req.destroy();
            }
          });
          stream.on("end", finish);
          stream.on("error", reject);
        }
      );
      req.on("error", reject);
      req.end();
    }
  );
}

/** HTTP fetch for user-supplied URLs: every hop is resolved, checked and pinned. */
export async function safeFetch(rawUrl: string, options: SafeFetchOptions = {}): Promise<SafeResponse> {
  const opts: Required<SafeFetchOptions> = {
    method: "GET",
    userAgent: "SiteIQ-Monitor/1.0",
    timeoutMs: 15_000,
    maxRedirects: 5,
    maxBytes: 1_500_000,
    ...options,
  };
  const started = Date.now();
  const deadline = started + opts.timeoutMs;
  const redirects: string[] = [];
  let current = rawUrl;

  for (;;) {
    const check = validateUrlSyntax(current);
    if (!check.valid || !check.normalizedUrl) throw new Error(check.reason ?? "Blocked URL");
    const url = new URL(check.normalizedUrl);
    const res = await requestOnce(url, await pinnedConnection(url.hostname), opts, deadline);
    const location = res.headers.location;

    if (res.status >= 300 && res.status < 400 && location) {
      if (redirects.length >= opts.maxRedirects) throw new Error("Too many redirects");
      current = new URL(location, url).toString();
      redirects.push(current);
      continue;
    }

    return {
      status: res.status,
      finalUrl: url.toString(),
      redirects,
      headers: res.headers,
      body: res.buffer.toString("utf8"),
      bytes: res.buffer.length,
      ms: Date.now() - started,
    };
  }
}
