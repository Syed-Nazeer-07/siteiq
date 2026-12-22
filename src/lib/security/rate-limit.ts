import { getDb } from "@/lib/db";

interface RateLimitEntry {
  timestamps: number[];
}

const memoryBuckets = new Map<string, RateLimitEntry>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  backend: "upstash" | "postgres" | "sqlite" | "memory";
}

function checkMemoryRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const cutoff = now - windowMs;
  const entry = memoryBuckets.get(key) ?? { timestamps: [] };
  entry.timestamps = entry.timestamps.filter((ts) => ts > cutoff);

  if (entry.timestamps.length >= maxRequests) {
    const oldest = entry.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    memoryBuckets.set(key, entry);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
      backend: "memory",
    };
  }

  entry.timestamps.push(now);
  memoryBuckets.set(key, entry);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - entry.timestamps.length),
    retryAfterSeconds: 0,
    backend: "memory",
  };
}

async function checkUpstashRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): Promise<RateLimitResult | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL?.replace(/\/$/, "");
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;

  const redisKey = `siteiq:rl:${key}`;
  try {
    const pipelineRes = await fetch(`${url}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", redisKey],
        ["PTTL", redisKey],
      ]),
      signal: AbortSignal.timeout(2500),
    });
    if (!pipelineRes.ok) return null;
    const data = (await pipelineRes.json()) as Array<{ result?: number }>;
    const count = Number(data[0]?.result ?? 1);
    let pttl = Number(data[1]?.result ?? -1);

    if (count === 1 || pttl < 0) {
      await fetch(`${url}/pexpire/${encodeURIComponent(redisKey)}/${windowMs}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(2000),
      }).catch(() => {});
      pttl = windowMs;
    }

    if (count > maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil(pttl / 1000)),
        backend: "upstash",
      };
    }

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - count),
      retryAfterSeconds: 0,
      backend: "upstash",
    };
  } catch {
    return null;
  }
}

export async function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): Promise<RateLimitResult> {
  const upstash = await checkUpstashRateLimit(key, maxRequests, windowMs);
  if (upstash) return upstash;

  try {
    return await getDb().checkDbRateLimit(key, maxRequests, windowMs);
  } catch {
    return checkMemoryRateLimit(key, maxRequests, windowMs);
  }
}

export function getRateLimiterBackend(): "upstash" | "postgres" | "sqlite" {
  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
    return "upstash";
  }
  return getDb().mode === "supabase" ? "postgres" : "sqlite";
}
