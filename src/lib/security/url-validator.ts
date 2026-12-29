import dns from "node:dns/promises";
import net from "node:net";

export interface UrlValidationResult {
  valid: boolean;
  normalizedUrl?: string;
  hostname?: string;
  reason?: string;
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata.goog",
  "169.254.169.254",
  "100.100.100.200",
]);

function getAllowedTestHosts(): Set<string> {
  const raw = process.env.SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS ?? "";
  return new Set(
    raw
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean)
  );
}

function ipv4ToInt(ip: string): number {
  const parts = ip.split(".").map((p) => Number.parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return -1;
  }
  return (((parts[0]! << 24) >>> 0) + (parts[1]! << 16) + (parts[2]! << 8) + parts[3]!) >>> 0;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const cleaned = ip.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (net.isIPv4(cleaned)) {
    const num = ipv4ToInt(cleaned);
    if (num < 0) return true;
    const inRange = (cidrBase: string, maskBits: number): boolean => {
      const base = ipv4ToInt(cidrBase);
      const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
      return (num & mask) === (base & mask);
    };
    return (
      inRange("0.0.0.0", 8) ||
      inRange("10.0.0.0", 8) ||
      inRange("100.64.0.0", 10) ||
      inRange("127.0.0.0", 8) ||
      inRange("169.254.0.0", 16) ||
      inRange("172.16.0.0", 12) ||
      inRange("192.0.0.0", 24) ||
      inRange("192.0.2.0", 24) ||
      inRange("192.168.0.0", 16) ||
      inRange("198.18.0.0", 15) ||
      inRange("198.51.100.0", 24) ||
      inRange("203.0.113.0", 24) ||
      inRange("224.0.0.0", 4) ||
      inRange("240.0.0.0", 4)
    );
  }

  if (net.isIPv6(cleaned)) {
    // Strip zone id like %eth0
    const noZone = cleaned.split("%")[0] ?? cleaned;
    if (noZone === "::" || noZone === "::1") return true;
    if (noZone.startsWith("::ffff:")) {
      const v4 = noZone.slice(7);
      if (net.isIPv4(v4)) return isPrivateOrReservedIp(v4);
      // Hex form ::ffff:7f00:1
      const hexParts = v4.split(":");
      if (hexParts.length === 2) {
        const hi = Number.parseInt(hexParts[0]!, 16);
        const lo = Number.parseInt(hexParts[1]!, 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const reconstructed = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
          return isPrivateOrReservedIp(reconstructed);
        }
      }
      return true;
    }
    const firstHextet = noZone.split(":")[0] || "0";
    const first = Number.parseInt(firstHextet, 16);
    if (Number.isNaN(first)) return true;
    // fc00::/7 (Unique Local Addresses)
    if ((first & 0xfe00) === 0xfc00) return true;
    // fe80::/10 (Link-local)
    if ((first & 0xffc0) === 0xfe80) return true;
    // ff00::/8 (Multicast)
    if ((first & 0xff00) === 0xff00) return true;
    return false;
  }

  return true;
}

function isBlockedHostname(hostname: string): boolean {
  return (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  );
}

/** Resolves a host to one address that is safe to connect to, or throws. */
export async function resolvePublicHost(rawHost: string): Promise<string> {
  return (await resolvePublicHosts(rawHost))[0]!;
}

/**
 * Connection options that dial only the addresses just checked, trying each in turn as a
 * browser does: one unreachable address must not make a working site look down.
 */
export async function pinnedConnection(rawHost: string) {
  const host = rawHost.replace(/^\[|\]$/g, "");
  const addresses = (await resolvePublicHosts(host)).map((address) => ({ address, family: net.isIP(address) }));
  const lookup: net.LookupFunction = (_name, options, callback) =>
    options.all ? callback(null, addresses) : callback(null, addresses[0]!.address, addresses[0]!.family);
  return { host, lookup, autoSelectFamily: true };
}

/** Every address of a host, IPv4 first, or an error if any of them is private. */
async function resolvePublicHosts(rawHost: string): Promise<string[]> {
  const host = rawHost.toLowerCase().replace(/^\[|\]$/g, "");
  const trusted = getAllowedTestHosts().has(host);
  if (!trusted && isBlockedHostname(host)) throw new Error(`Blocked host "${host}"`);

  const addresses = net.isIP(host)
    ? [host]
    : (await dns.lookup(host, { all: true })).map((record) => record.address);
  if (addresses.length === 0) throw new Error(`No address for "${host}"`);
  if (!trusted && addresses.some(isPrivateOrReservedIp)) {
    throw new Error(`"${host}" points to a private or reserved address`);
  }
  return addresses.sort((a, b) => Number(net.isIPv6(a)) - Number(net.isIPv6(b)));
}

export function validateUrlSyntax(rawUrl: string): UrlValidationResult {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, reason: "Invalid URL syntax." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      valid: false,
      reason: `Unsupported URL scheme "${parsed.protocol}". Only http and https are allowed.`,
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      reason: "Embedded credentials in URLs are not permitted.",
    };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!hostname) {
    return { valid: false, reason: "URL hostname is empty." };
  }

  const allowedTestHosts = getAllowedTestHosts();
  if (allowedTestHosts.has(hostname)) {
    return {
      valid: true,
      normalizedUrl: parsed.toString(),
      hostname,
    };
  }

  if (isBlockedHostname(hostname)) {
    return {
      valid: false,
      reason: `Hostname "${hostname}" is blocked by SSRF policy.`,
    };
  }

  if (net.isIP(hostname) !== 0 && isPrivateOrReservedIp(hostname)) {
    return {
      valid: false,
      reason: `Private, loopback, link-local, or reserved IP "${hostname}" is blocked by SSRF policy.`,
    };
  }

  return {
    valid: true,
    normalizedUrl: parsed.toString(),
    hostname,
  };
}

export async function validateUrlWithDns(rawUrl: string): Promise<UrlValidationResult> {
  const syntax = validateUrlSyntax(rawUrl);
  if (!syntax.valid || !syntax.hostname) return syntax;

  const allowedTestHosts = getAllowedTestHosts();
  if (allowedTestHosts.has(syntax.hostname)) {
    return syntax;
  }

  if (net.isIP(syntax.hostname) !== 0) {
    return syntax;
  }

  try {
    const records = await dns.lookup(syntax.hostname, { all: true });
    if (records.length === 0) {
      return { valid: false, reason: `DNS lookup returned no addresses for "${syntax.hostname}".` };
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return {
          valid: false,
          reason: `Hostname "${syntax.hostname}" resolved to blocked internal/reserved IP "${rec.address}".`,
        };
      }
    }
    return syntax;
  } catch (err) {
    return {
      valid: false,
      reason: `DNS resolution failed for "${syntax.hostname}": ${
        err instanceof Error ? err.message : "unknown error"
      }`,
    };
  }
}
