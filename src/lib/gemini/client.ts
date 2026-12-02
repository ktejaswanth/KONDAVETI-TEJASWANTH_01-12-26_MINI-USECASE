import { GoogleGenAI } from "@google/genai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getServerEnv } from "@/lib/env";
import { checkRateLimitDistributed } from "@/lib/security/rate-limit";

export class GeminiServiceError extends Error {
  code:
    | "UNCONFIGURED"
    | "RATE_LIMITED"
    | "TIMEOUT"
    | "VALIDATION_ERROR"
    | "API_ERROR";
  status: number;

  constructor(
    message: string,
    code: GeminiServiceError["code"],
    status = 500
  ) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export interface GeminiUsageMetadata {
  modelId: string;
  promptTokens?: number;
  candidatesTokens?: number;
  totalTokens?: number;
  latencyMs: number;
}

export function getGeminiClient(): {
  client: GoogleGenAI;
  defaultModel: string;
  reasoningModel: string;
  timeoutMs: number;
  maxOutputTokens: number;
} {
  const env = getServerEnv();
  if (!env.geminiApiKey) {
    throw new GeminiServiceError(
      "Google Gemini API key is not configured. Add GEMINI_API_KEY to your server environment.",
      "UNCONFIGURED",
      503
    );
  }

  return {
    client: new GoogleGenAI({ apiKey: env.geminiApiKey }),
    defaultModel: env.geminiModel,
    reasoningModel: env.geminiReasoningModel,
    timeoutMs: env.geminiTimeoutMs,
    maxOutputTokens: env.geminiMaxOutputTokens,
  };
}

export async function enforceGeminiRateLimit(
  restaurantId: string,
  userId: string,
  supabase?: SupabaseClient
) {
  const env = getServerEnv();
  const result = await checkRateLimitDistributed({
    scope: "gemini",
    restaurantId,
    userId,
    limitPerMinute: env.geminiRateLimitPerMin,
    supabase,
  });
  if (!result.allowed) {
    throw new GeminiServiceError(
      `AI request rate limit exceeded. Try again in ${Math.ceil(result.resetMs / 1000)}s.`,
      "RATE_LIMITED",
      429
    );
  }
}

export async function withGeminiTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new GeminiServiceError(
              `Gemini request timed out after ${timeoutMs}ms.`,
              "TIMEOUT",
              504
            )
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Common AI response validation layer using Zod.
 * Cleans markdown fences if returned and validates JSON structure before persistence.
 */
export function parseAndValidateGeminiJson<T>(
  rawText: string,
  schema: z.ZodType<T>
): T {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new GeminiServiceError(
      `AI returned invalid JSON: ${err instanceof Error ? err.message : "parse error"}`,
      "VALIDATION_ERROR",
      502
    );
  }

  const result = schema.safeParse(parsed);
  if (!result.success) {
    throw new GeminiServiceError(
      `AI response failed schema validation: ${result.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ")}`,
      "VALIDATION_ERROR",
      502
    );
  }

  return result.data;
}

function isRetryableModelError(err: unknown): boolean {
  if (err instanceof GeminiServiceError) {
    return err.code === "TIMEOUT" || err.status === 429 || err.status >= 500;
  }
  const status =
    typeof err === "object" && err !== null && "status" in err
      ? Number((err as { status?: number }).status)
      : 0;
  if ([404, 429, 500, 502, 503, 504].includes(status)) return true;
  const msg = err instanceof Error ? err.message : String(err || "");
  return /(503|429|404|UNAVAILABLE|RESOURCE_EXHAUSTED|NOT_FOUND|high demand|quota|timed out|timeout)/i.test(
    msg
  );
}

export async function generateContentWithModelFallback(params: {
  client: GoogleGenAI;
  preferredModels: string[];
  contents: Parameters<GoogleGenAI["models"]["generateContent"]>[0]["contents"];
  config: Parameters<GoogleGenAI["models"]["generateContent"]>[0]["config"];
  timeoutMs: number;
}): Promise<{
  response: Awaited<ReturnType<GoogleGenAI["models"]["generateContent"]>>;
  modelId: string;
}> {
  const candidates = Array.from(
    new Set(
      [
        ...params.preferredModels,
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite",
      ].filter(Boolean)
    )
  );

  let lastError: unknown = null;
  for (let i = 0; i < candidates.length; i++) {
    const modelId = candidates[i];
    // Cap per-attempt wait on earlier models so fallbacks stay responsive
    const perAttemptTimeout =
      i < candidates.length - 1
        ? Math.min(params.timeoutMs, 12000)
        : params.timeoutMs;
    try {
      const response = await withGeminiTimeout(
        params.client.models.generateContent({
          model: modelId,
          contents: params.contents,
          config: params.config,
        }),
        perAttemptTimeout
      );
      return { response, modelId };
    } catch (err) {
      lastError = err;
      if (!isRetryableModelError(err)) {
        throw err;
      }
    }
  }

  if (lastError instanceof GeminiServiceError) throw lastError;
  throw new GeminiServiceError(
    `Gemini API call failed: ${lastError instanceof Error ? lastError.message : "unknown error"}`,
    "API_ERROR",
    502
  );
}

export async function generateStructuredGeminiResponse<T>(params: {
  restaurantId: string;
  userId: string;
  systemInstruction: string;
  prompt: string;
  schema: z.ZodType<T>;
  useReasoningModel?: boolean;
  supabase?: SupabaseClient;
}): Promise<{ data: T; usage: GeminiUsageMetadata }> {
  await enforceGeminiRateLimit(params.restaurantId, params.userId, params.supabase);
  const { client, defaultModel, reasoningModel, timeoutMs, maxOutputTokens } =
    getGeminiClient();
  const primaryModel = params.useReasoningModel ? reasoningModel : defaultModel;
  const startedAt = Date.now();

  try {
    const { response, modelId } = await generateContentWithModelFallback({
      client,
      preferredModels: [primaryModel, defaultModel],
      contents: params.prompt,
      config: {
        systemInstruction: params.systemInstruction,
        responseMimeType: "application/json",
        temperature: 0.2,
        maxOutputTokens,
      },
      timeoutMs,
    });

    const text = response.text || "";
    const data = parseAndValidateGeminiJson(text, params.schema);

    const usage: GeminiUsageMetadata = {
      modelId,
      promptTokens: response.usageMetadata?.promptTokenCount,
      candidatesTokens: response.usageMetadata?.candidatesTokenCount,
      totalTokens: response.usageMetadata?.totalTokenCount,
      latencyMs: Date.now() - startedAt,
    };

    return { data, usage };
  } catch (err) {
    if (err instanceof GeminiServiceError) throw err;
    throw new GeminiServiceError(
      `Gemini API call failed: ${err instanceof Error ? err.message : "unknown error"}`,
      "API_ERROR",
      502
    );
  }
}
