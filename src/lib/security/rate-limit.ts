import type { SupabaseClient } from "@supabase/supabase-js";
import { getServerEnv } from "@/lib/env";

// Production-compatible rate limiter:
// 1. Upstash Redis REST API (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN)
// 2. Supabase PostgreSQL atomic bucket RPC (public.check_rate_limit)
// 3. Safe local-development in-memory sliding-window fallback

interface RateEntry {
  timestamps: number[];
}

const memoryStore = new Map<string, RateEntry>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetMs: number;
  backend?: "upstash_redis" | "supabase_postgres" | "memory_fallback";
}

export function buildUserRestaurantRateKey(
  scope: string,
  restaurantId: string,
  userId: string
): string {
  return `${scope}:rest:${restaurantId}:user:${userId}`;
}

export function checkRateLimit(
  key: string,
  limitPerMinute: number,
  windowMs = 60_000
): RateLimitResult {
  const now = Date.now();
  const cutoff = now - windowMs;
  const entry = memoryStore.get(key) ?? { timestamps: [] };

  entry.timestamps = entry.timestamps.filter((ts) => ts > cutoff);

  if (entry.timestamps.length >= limitPerMinute) {
    const oldest = entry.timestamps[0] ?? now;
    memoryStore.set(key, entry);
    return {
      allowed: false,
      remaining: 0,
      resetMs: Math.max(0, oldest + windowMs - now),
      backend: "memory_fallback",
    };
  }

  entry.timestamps.push(now);
  memoryStore.set(key, entry);

  return {
    allowed: true,
    remaining: Math.max(0, limitPerMinute - entry.timestamps.length),
    resetMs: windowMs,
    backend: "memory_fallback",
  };
}

async function checkUpstashRateLimit(
  key: string,
  limitPerMinute: number,
  windowMs: number,
  restUrl: string,
  restToken: string
): Promise<RateLimitResult | null> {
  try {
    const base = restUrl.replace(/\/$/, "");
    const res = await fetch(`${base}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${restToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", `traytrack:rl:${key}`],
        ["PTTL", `traytrack:rl:${key}`],
      ]),
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;

    const payload = (await res.json()) as Array<{ result?: number; error?: string }>;
    const count = Number(payload?.[0]?.result ?? 0);
    let pttl = Number(payload?.[1]?.result ?? -1);

    if (count === 1 || pttl < 0) {
      await fetch(`${base}/pexpire/${encodeURIComponent(`traytrack:rl:${key}`)}/${windowMs}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${restToken}` },
        cache: "no-store",
        signal: AbortSignal.timeout(2000),
      }).catch(() => undefined);
      pttl = windowMs;
    }

    return {
      allowed: count <= limitPerMinute,
      remaining: Math.max(0, limitPerMinute - count),
      resetMs: Math.max(0, pttl),
      backend: "upstash_redis",
    };
  } catch {
    return null;
  }
}

async function checkSupabaseRateLimit(
  key: string,
  limitPerMinute: number,
  windowMs: number,
  supabase?: SupabaseClient
): Promise<RateLimitResult | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.rpc("check_rate_limit", {
      p_bucket_key: key,
      p_limit: limitPerMinute,
      p_window_ms: windowMs,
    });
    if (error || !data) return null;

    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row.allowed !== "boolean") return null;

    return {
      allowed: row.allowed,
      remaining: Number(row.remaining ?? 0),
      resetMs: Number(row.reset_ms ?? windowMs),
      backend: "supabase_postgres",
    };
  } catch {
    return null;
  }
}

export async function checkRateLimitDistributed(params: {
  scope: string;
  restaurantId: string;
  userId: string;
  limitPerMinute: number;
  windowMs?: number;
  supabase?: SupabaseClient;
}): Promise<RateLimitResult> {
  const windowMs = params.windowMs ?? 60_000;
  const key = buildUserRestaurantRateKey(
    params.scope,
    params.restaurantId,
    params.userId
  );
  const env = getServerEnv();

  if (env.upstashRedisRestUrl && env.upstashRedisRestToken) {
    const upstash = await checkUpstashRateLimit(
      key,
      params.limitPerMinute,
      windowMs,
      env.upstashRedisRestUrl,
      env.upstashRedisRestToken
    );
    if (upstash) return upstash;
  }

  if (params.supabase) {
    const pg = await checkSupabaseRateLimit(
      key,
      params.limitPerMinute,
      windowMs,
      params.supabase
    );
    if (pg) return pg;
  }

  return checkRateLimit(key, params.limitPerMinute, windowMs);
}

export function clearRateLimitStore() {
  memoryStore.clear();
}
