import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { z } from "zod";
import { handleApiError } from "@/lib/api/response";
import { GeminiServiceError } from "@/lib/gemini/client";
import { getServerEnv } from "@/lib/env";
import { checkRateLimitDistributed } from "@/lib/security/rate-limit";
import { ApiAuthError, createServerSupabaseClient } from "@/lib/supabase/server";
import { toPlayableWav } from "@/lib/voice/wav";
import {
  AI_VOICES,
  DEFAULT_ACCENT,
  DEFAULT_AI_VOICE,
  VOICE_ACCENTS,
} from "@/lib/voice/voices";
import { APP_LANGUAGES, languageInfo, type AppLanguage } from "@/lib/i18n/languages";

const ttsSchema = z.object({
  text: z.string().trim().min(1).max(1200),
  voice: z.enum(AI_VOICES.map((v) => v.id) as [string, ...string[]]).default(DEFAULT_AI_VOICE),
  accent: z
    .enum(VOICE_ACCENTS.map((a) => a.id) as [string, ...string[]])
    .default(DEFAULT_ACCENT),
  language: z.enum(APP_LANGUAGES.map((l) => l.id) as [AppLanguage, ...AppLanguage[]]).default("en"),
});

interface CachedAudio {
  audio: Buffer;
  contentType: string;
  cloned: boolean;
}

// Small in-process LRU so repeated tour lines don't re-bill the TTS model.
const AUDIO_CACHE = new Map<string, CachedAudio>();
const MAX_CACHE_ENTRIES = 80;

function cacheGet(key: string) {
  const hit = AUDIO_CACHE.get(key);
  if (hit) {
    AUDIO_CACHE.delete(key);
    AUDIO_CACHE.set(key, hit);
  }
  return hit;
}

function cacheSet(key: string, value: CachedAudio) {
  AUDIO_CACHE.set(key, value);
  while (AUDIO_CACHE.size > MAX_CACHE_ENTRIES) {
    const oldest = AUDIO_CACHE.keys().next().value;
    if (oldest === undefined) break;
    AUDIO_CACHE.delete(oldest);
  }
}

function ttsModels(): string[] {
  const configured = process.env.GEMINI_TTS_MODEL || "";
  return Array.from(
    new Set(
      [
        configured,
        "gemini-3.8-flash-lite-tts",
        "gemini-3.8-flash-tts",
        "gemini-3.1-flash-tts-preview",
        "gemini-2.5-flash-preview-tts",
      ].filter(
        Boolean
      )
    )
  );
}

/**
 * Gemini 3.8 TTS models speak every word they are given (they don't accept style
 * instructions), so they get the plain text only. Older TTS models follow a style prompt.
 */
function acceptsStylePrompt(model: string) {
  return !model.startsWith("gemini-3.8");
}

function audioResponse(entry: CachedAudio, cached: boolean) {
  return new NextResponse(new Uint8Array(entry.audio), {
    status: 200,
    headers: {
      "Content-Type": entry.contentType,
      "Content-Length": String(entry.audio.length),
      "Cache-Control": "private, max-age=86400",
      "X-TrayTrack-TTS-Cache": cached ? "hit" : "miss",
      "X-TrayTrack-Voice": entry.cloned ? "cloned" : "ai",
    },
  });
}

/**
 * ElevenLabs model per language. eleven_multilingual_v2 covers English and Hindi but not Telugu,
 * so Telugu uses eleven_v3. Override with ELEVENLABS_MODEL_ID_EN / _TE / _HI.
 */
function elevenLabsModel(language: AppLanguage): string {
  const perLang = process.env[`ELEVENLABS_MODEL_ID_${language.toUpperCase()}`];
  if (perLang) return perLang;
  if (language === "te") return "eleven_v3";
  return process.env.ELEVENLABS_MODEL_ID || "eleven_multilingual_v2";
}

/**
 * Optional cloned voice (the owner's own voice) via ElevenLabs.
 * Enabled when ELEVENLABS_API_KEY + ELEVENLABS_VOICE_ID are set; ELEVENLABS_LANGUAGES
 * (default "en,hi,te") limits which tour languages use it. Falls back to Gemini on any error.
 */
async function tryClonedVoice(text: string, language: AppLanguage): Promise<CachedAudio | null> {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  const voiceId = process.env.ELEVENLABS_VOICE_ID;
  if (!apiKey || !voiceId) return null;
  const langs = (process.env.ELEVENLABS_LANGUAGES || "en,te,hi").split(",").map((l) => l.trim());
  if (!langs.includes(language)) return null;
  try {
    const res = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "xi-api-key": apiKey, Accept: "audio/mpeg" },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          text,
          model_id: elevenLabsModel(language),
          language_code: language,
        }),
      }
    );
    if (!res.ok) {
      console.warn("[TTS] Cloned voice unavailable:", res.status, (await res.text()).slice(0, 200));
      return null;
    }
    return { audio: Buffer.from(await res.arrayBuffer()), contentType: "audio/mpeg", cloned: true };
  } catch (err) {
    console.warn("[TTS] Cloned voice failed:", err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * POST /api/v1/ai/tts — turns narration text into natural, human-sounding speech
 * using Gemini's text-to-speech models. Signed-in users only.
 */
export async function POST(req: NextRequest) {
  try {
    const body = ttsSchema.parse(await req.json().catch(() => ({})));

    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new ApiAuthError("Authentication required.", 401);

    const accent = VOICE_ACCENTS.find((a) => a.id === body.accent) ?? VOICE_ACCENTS[0];
    const cacheKey = createHash("sha256")
      .update(`${body.voice}|${accent.id}|${body.language}|${body.text}`)
      .digest("hex");

    const cached = cacheGet(cacheKey);
    if (cached) return audioResponse(cached, true);

    // TTS is more expensive than chat, so it gets its own (generous) per-user bucket.
    const limit = await checkRateLimitDistributed({
      scope: "tts",
      restaurantId: "voice",
      userId: user.id,
      limitPerMinute: Number(process.env.GEMINI_TTS_RATE_LIMIT_PER_MIN || "40"),
    });
    if (!limit.allowed) {
      throw new GeminiServiceError(
        `Voice rate limit reached. Try again in ${Math.ceil(limit.resetMs / 1000)}s.`,
        "RATE_LIMITED",
        429
      );
    }

    const cloned = await tryClonedVoice(body.text, body.language);
    if (cloned) {
      cacheSet(cacheKey, cloned);
      return audioResponse(cloned, false);
    }

    const apiKey = getServerEnv().geminiApiKey;
    if (!apiKey) {
      throw new GeminiServiceError("GEMINI_API_KEY is not configured.", "UNCONFIGURED", 503);
    }
    const timeoutMs = Math.max(8000, getServerEnv().geminiTimeoutMs);
    const style =
      body.language === "en" ? accent.prompt : languageInfo(body.language).ttsInstruction;
    const styledPrompt = `Read the following aloud ${style}, like a friendly human kitchen manager talking to a colleague — relaxed pace, natural pauses, warm and conversational, not robotic:\n\n${body.text}`;

    let lastErr: unknown = null;
    const failures: string[] = [];
    for (const model of ttsModels()) {
      try {
        // Direct REST call: the SDK's request mapping drops/renames speechConfig for TTS models.
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            signal: AbortSignal.timeout(timeoutMs),
            body: JSON.stringify({
              contents: [
                { role: "user", parts: [{ text: acceptsStylePrompt(model) ? styledPrompt : body.text }] },
              ],
              generationConfig: {
                responseModalities: ["AUDIO"],
                speechConfig: {
                  voiceConfig: { prebuiltVoiceConfig: { voiceName: body.voice } },
                },
              },
            }),
          }
        );
        if (!res.ok) throw new Error(`${model} returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
        const json = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> };
          }>;
        };

        const part = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
        const data = part?.inlineData?.data;
        if (!data) throw new Error(`No audio returned by ${model}`);

        const entry: CachedAudio = {
          audio: toPlayableWav(data, part?.inlineData?.mimeType || "audio/L16;rate=24000"),
          contentType: "audio/wav",
          cloned: false,
        };
        cacheSet(cacheKey, entry);
        return audioResponse(entry, false);
      } catch (err) {
        lastErr = err;
        failures.push(err instanceof Error ? err.message.slice(0, 120) : String(err));
      }
    }

    if (lastErr instanceof GeminiServiceError) throw lastErr;
    throw new GeminiServiceError(
      `Voice generation unavailable: ${failures.join(" | ") || "unknown error"}`,
      "API_ERROR",
      502
    );
  } catch (err) {
    return handleApiError(err);
  }
}
