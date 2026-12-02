// Centralized environment configuration and active integration health probes.
// Server-only secrets are never imported into client components or returned by health endpoints.

export const publicEnv = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "",
  supabaseAnonKey:
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    "",
  appUrl: process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
};

export function getServerEnv() {
  return {
    supabaseUrl: process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "",
    supabaseAnonKey:
      process.env.SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      "",
    supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
    databaseUrl: process.env.DATABASE_URL || "",
    geminiApiKey: process.env.GEMINI_API_KEY || "",
    // Configurable Gemini models verified against Google Gemini API models catalog
    geminiModel: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
    geminiReasoningModel: process.env.GEMINI_REASONING_MODEL || "gemini-3.8-flash",
    geminiRateLimitPerMin: Number(process.env.GEMINI_RATE_LIMIT_PER_MIN || "30"),
    geminiTimeoutMs: Number(process.env.GEMINI_TIMEOUT_MS || "25000"),
    geminiMaxOutputTokens: Number(process.env.GEMINI_MAX_OUTPUT_TOKENS || "4096"),
    upstashRedisRestUrl: process.env.UPSTASH_REDIS_REST_URL || "",
    upstashRedisRestToken: process.env.UPSTASH_REDIS_REST_TOKEN || "",
    aiServiceUrl: process.env.AI_SERVICE_URL || "",
    aiServiceSecret: process.env.AI_SERVICE_SECRET || "",
  };
}

export type ServiceConnectivityStatus =
  | "unconfigured"
  | "configured"
  | "reachable"
  | "unavailable";

export interface ServiceProbeResult {
  configured: boolean;
  reachable: boolean;
  status: ServiceConnectivityStatus;
  latencyMs?: number;
  httpStatus?: number;
}

export interface IntegrationStatusSummary {
  supabaseConfigured: boolean;
  supabaseReachable: boolean;
  supabaseAdminConfigured: boolean;
  geminiConfigured: boolean;
  geminiReachable: boolean;
  geminiModel: string;
  geminiReasoningModel: string;
  mlServiceConfigured: boolean;
  mlServiceReachable: boolean;
  rateLimiterBackend: "upstash_redis" | "supabase_postgres" | "memory_dev_fallback";
  services: {
    supabase: ServiceProbeResult & { adminConfigured: boolean };
    gemini: ServiceProbeResult & { model: string; reasoningModel: string };
    mlService: ServiceProbeResult & {
      secretConfigured: boolean;
      secretEnforced?: boolean;
      yoloEnabled?: boolean;
      durableJobs?: boolean;
    };
  };
}

async function fetchWithLocalhostIpv4Fallback(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (err) {
    if (url.startsWith("http://localhost:") || url.startsWith("http://localhost/")) {
      return await fetch(url.replace("http://localhost", "http://127.0.0.1"), init);
    }
    throw err;
  }
}

async function probeUrl(
  url: string,
  init: RequestInit = {},
  timeoutMs = 3500
): Promise<{ ok: boolean; status?: number; latencyMs: number; json?: Record<string, unknown> }> {
  const started = Date.now();
  try {
    const res = await fetchWithLocalhostIpv4Fallback(url, {
      ...init,
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const latencyMs = Date.now() - started;
    let json: Record<string, unknown> | undefined;
    try {
      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        json = (await res.json()) as Record<string, unknown>;
      }
    } catch {
      // Ignore non-JSON bodies
    }
    return { ok: res.ok, status: res.status, latencyMs, json };
  } catch {
    return { ok: false, latencyMs: Date.now() - started };
  }
}

export async function getIntegrationStatus(): Promise<IntegrationStatusSummary> {
  const env = getServerEnv();
  const supabaseConfigured = Boolean(env.supabaseUrl && env.supabaseAnonKey);
  const supabaseAdminConfigured = Boolean(env.supabaseUrl && env.supabaseServiceRoleKey);
  const geminiConfigured = Boolean(env.geminiApiKey);
  const mlServiceConfigured = Boolean(env.aiServiceUrl && env.aiServiceUrl.trim());
  const upstashConfigured = Boolean(env.upstashRedisRestUrl && env.upstashRedisRestToken);

  const [supabaseProbe, geminiProbe, mlProbe] = await Promise.all([
    supabaseConfigured
      ? probeUrl(`${env.supabaseUrl.replace(/\/$/, "")}/auth/v1/health`, {
          headers: { apikey: env.supabaseAnonKey },
        })
      : Promise.resolve(null),
    geminiConfigured
      ? probeUrl("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", {
          headers: { "x-goog-api-key": env.geminiApiKey },
        })
      : Promise.resolve(null),
    mlServiceConfigured
      ? probeUrl(`${env.aiServiceUrl.replace(/\/$/, "")}/health`)
      : Promise.resolve(null),
  ]);

  const supabaseResult: IntegrationStatusSummary["services"]["supabase"] = {
    configured: supabaseConfigured,
    reachable: Boolean(supabaseProbe?.ok),
    status: !supabaseConfigured
      ? "unconfigured"
      : supabaseProbe?.ok
        ? "reachable"
        : "unavailable",
    latencyMs: supabaseProbe?.latencyMs,
    httpStatus: supabaseProbe?.status,
    adminConfigured: supabaseAdminConfigured,
  };

  const geminiResult: IntegrationStatusSummary["services"]["gemini"] = {
    configured: geminiConfigured,
    reachable: Boolean(geminiProbe?.ok),
    status: !geminiConfigured
      ? "unconfigured"
      : geminiProbe?.ok
        ? "reachable"
        : "unavailable",
    latencyMs: geminiProbe?.latencyMs,
    httpStatus: geminiProbe?.status,
    model: env.geminiModel,
    reasoningModel: env.geminiReasoningModel,
  };

  const mlJson = mlProbe?.json;
  const mlResult: IntegrationStatusSummary["services"]["mlService"] = {
    configured: mlServiceConfigured,
    reachable: Boolean(mlProbe?.ok && mlJson?.status === "ok"),
    status: !mlServiceConfigured
      ? "unconfigured"
      : mlProbe?.ok && mlJson?.status === "ok"
        ? "reachable"
        : "unavailable",
    latencyMs: mlProbe?.latencyMs,
    httpStatus: mlProbe?.status,
    secretConfigured: Boolean(env.aiServiceSecret),
    secretEnforced:
      typeof mlJson?.secret_enforced === "boolean" ? mlJson.secret_enforced : undefined,
    yoloEnabled:
      typeof mlJson?.yolo_enabled === "boolean" ? mlJson.yolo_enabled : undefined,
    durableJobs:
      typeof mlJson?.durable_jobs === "boolean" ? mlJson.durable_jobs : undefined,
  };

  const rateLimiterBackend = upstashConfigured
    ? "upstash_redis"
    : supabaseConfigured
      ? "supabase_postgres"
      : "memory_dev_fallback";

  return {
    supabaseConfigured,
    supabaseReachable: supabaseResult.reachable,
    supabaseAdminConfigured,
    geminiConfigured,
    geminiReachable: geminiResult.reachable,
    geminiModel: env.geminiModel,
    geminiReasoningModel: env.geminiReasoningModel,
    mlServiceConfigured,
    mlServiceReachable: mlResult.reachable,
    rateLimiterBackend,
    services: {
      supabase: supabaseResult,
      gemini: geminiResult,
      mlService: mlResult,
    },
  };
}
