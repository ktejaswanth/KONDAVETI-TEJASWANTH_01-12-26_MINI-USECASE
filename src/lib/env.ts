// Centralized environment configuration and integration readiness checks.
// Server-only secrets are never imported into client components.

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
    // Configurable Gemini models — never hardcode deprecated versions
    geminiModel: process.env.GEMINI_MODEL || "gemini-3.8-flash",
    geminiReasoningModel: process.env.GEMINI_REASONING_MODEL || "gemini-4-carbon",
    geminiRateLimitPerMin: Number(process.env.GEMINI_RATE_LIMIT_PER_MIN || "30"),
    geminiTimeoutMs: Number(process.env.GEMINI_TIMEOUT_MS || "25000"),
    geminiMaxOutputTokens: Number(process.env.GEMINI_MAX_OUTPUT_TOKENS || "4096"),
    aiServiceUrl: process.env.AI_SERVICE_URL || "http://localhost:8000",
    aiServiceSecret: process.env.AI_SERVICE_SECRET || "",
  };
}

export function getIntegrationStatus() {
  const env = getServerEnv();
  return {
    supabaseConfigured: Boolean(env.supabaseUrl && env.supabaseAnonKey),
    supabaseAdminConfigured: Boolean(env.supabaseUrl && env.supabaseServiceRoleKey),
    geminiConfigured: Boolean(env.geminiApiKey),
    geminiModel: env.geminiModel,
    geminiReasoningModel: env.geminiReasoningModel,
    mlServiceConfigured: Boolean(env.aiServiceUrl),
  };
}
