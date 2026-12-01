// Sliding-window in-memory rate limiter for API & Gemini endpoints.
// In multi-instance production deployments, replace or back with Redis/Upstash.

interface RateEntry {
  timestamps: number[];
}

const store = new Map<string, RateEntry>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetMs: number;
}

export function checkRateLimit(
  key: string,
  limitPerMinute: number,
  windowMs = 60_000
): RateLimitResult {
  const now = Date.now();
  const cutoff = now - windowMs;
  const entry = store.get(key) ?? { timestamps: [] };

  entry.timestamps = entry.timestamps.filter((ts) => ts > cutoff);

  if (entry.timestamps.length >= limitPerMinute) {
    const oldest = entry.timestamps[0] ?? now;
    store.set(key, entry);
    return {
      allowed: false,
      remaining: 0,
      resetMs: Math.max(0, oldest + windowMs - now),
    };
  }

  entry.timestamps.push(now);
  store.set(key, entry);

  return {
    allowed: true,
    remaining: Math.max(0, limitPerMinute - entry.timestamps.length),
    resetMs: windowMs,
  };
}

export function clearRateLimitStore() {
  store.clear();
}
