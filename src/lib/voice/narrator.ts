"use client";

// TrayTrack narrator: speaks text in the most human voice available.
//
// Priority (mode "auto"):
//   1. The user's OWN recorded clip  -> recorded in Settings (IndexedDB) or public/voice/<clipId>.(mp3|m4a|wav|webm|ogg)
//   2. Gemini AI human voice         -> POST /api/v1/ai/tts
//   3. Best natural browser voice    -> Web Speech API (prefers "Natural"/"Online"/"Neural" voices)

import {
  DEFAULT_ACCENT,
  DEFAULT_AI_VOICE,
  isAccentId,
  isAiVoiceId,
  type AiVoiceId,
  type VoiceAccentId,
} from "./voices";
import { getRecordedClip } from "./clip-store";
import { DEFAULT_LANGUAGE, languageInfo, type AppLanguage } from "@/lib/i18n/languages";

export type VoiceMode = "auto" | "own" | "ai" | "browser";
export type VoiceSource = "own" | "clone" | "ai" | "browser";

export interface VoicePrefs {
  mode: VoiceMode;
  aiVoice: AiVoiceId;
  accent: VoiceAccentId;
}

const PREFS_KEY = "traytrack_voice_prefs_v1";
const PREFS_EVENT = "traytrack-voice-prefs";

export const DEFAULT_VOICE_PREFS: VoicePrefs = {
  mode: "auto",
  aiVoice: DEFAULT_AI_VOICE,
  accent: DEFAULT_ACCENT,
};

export function getVoicePrefs(): VoicePrefs {
  if (typeof window === "undefined") return DEFAULT_VOICE_PREFS;
  try {
    const raw = JSON.parse(window.localStorage.getItem(PREFS_KEY) || "{}");
    return {
      mode: ["auto", "own", "ai", "browser"].includes(raw.mode) ? raw.mode : "auto",
      aiVoice: isAiVoiceId(raw.aiVoice) ? raw.aiVoice : DEFAULT_AI_VOICE,
      accent: isAccentId(raw.accent) ? raw.accent : DEFAULT_ACCENT,
    };
  } catch {
    return DEFAULT_VOICE_PREFS;
  }
}

export function setVoicePrefs(next: Partial<VoicePrefs>) {
  if (typeof window === "undefined") return;
  const merged = { ...getVoicePrefs(), ...next };
  window.localStorage.setItem(PREFS_KEY, JSON.stringify(merged));
  window.dispatchEvent(new CustomEvent(PREFS_EVENT));
}

export function subscribeVoicePrefs(cb: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(PREFS_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(PREFS_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

// ---------- own recorded clips ----------
const clipLookup = new Map<string, Promise<string | null>>();
let shippedClips: Promise<Record<string, string>> | null = null;

/** One request lists the clips shipped in public/voice/ (no 404 probing per file). */
function getShippedClips(): Promise<Record<string, string>> {
  if (!shippedClips) {
    shippedClips = fetch("/api/v1/voice/clips")
      .then((r) => (r.ok ? r.json() : { clips: {} }))
      .then((j) => (j?.clips as Record<string, string>) || {})
      .catch(() => ({}));
  }
  return shippedClips;
}

/** Resolves the URL of the user's recorded clip for this id, or null if none was added. */
export function findOwnClip(clipId: string): Promise<string | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  let pending = clipLookup.get(clipId);
  if (!pending) {
    pending = (async () => {
      const recorded = await getRecordedClip(clipId);
      if (recorded) return URL.createObjectURL(recorded);
      const shipped = await getShippedClips();
      return shipped[clipId] ?? null;
    })();
    clipLookup.set(clipId, pending);
  }
  return pending;
}

/** Call after recording/deleting a clip so the next lookup sees the change. */
export function invalidateOwnClip(clipId: string) {
  clipLookup.delete(clipId);
}

// ---------- AI (Gemini) voice ----------
class AiVoiceError extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message);
  }
}

interface AiAudio {
  url: string;
  cloned: boolean;
}
const aiAudioCache = new Map<string, Promise<AiAudio>>();

function aiKey(text: string, prefs: VoicePrefs, lang: AppLanguage) {
  return `${prefs.aiVoice}|${prefs.accent}|${lang}|${text}`;
}

function fetchAiAudio(text: string, prefs: VoicePrefs, lang: AppLanguage): Promise<AiAudio> {
  const key = aiKey(text, prefs, lang);
  let pending = aiAudioCache.get(key);
  if (!pending) {
    pending = (async () => {
      const request = () =>
        fetch("/api/v1/ai/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, voice: prefs.aiVoice, accent: prefs.accent, language: lang }),
        });
      const res = await request();
      if (!res.ok) {
        const msg = await res.json().catch(() => ({}));
        throw new AiVoiceError(msg.error || `Voice service returned ${res.status}`, res.status);
      }
      const cloned = res.headers.get("x-traytrack-voice") === "cloned";
      return { url: URL.createObjectURL(await res.blob()), cloned };
    })();
    aiAudioCache.set(key, pending);
    pending.catch(() => aiAudioCache.delete(key));
  }
  return pending;
}

// If the AI voice is out of quota / down, don't make every line wait for a failing call.
const AI_COOLDOWN_MS = 60 * 1000;
let aiUnavailableUntil = 0;
function aiVoiceAvailable() {
  return Date.now() >= aiUnavailableUntil;
}

/** Warms the voice cache so the next line starts instantly. */
export function prefetchNarration(text: string, clipId?: string, lang: AppLanguage = DEFAULT_LANGUAGE) {
  const prefs = getVoicePrefs();
  if (prefs.mode === "browser" || !aiVoiceAvailable()) return;
  void (async () => {
    if (clipId && (await findOwnClip(clipId))) return;
    fetchAiAudio(text, prefs, lang).catch(() => undefined);
  })();
}

// ---------- browser voice ----------
function pickBrowserVoice(accent: VoiceAccentId, lang: AppLanguage): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const all = window.speechSynthesis.getVoices();
  if (lang !== "en") {
    const prefix = languageInfo(lang).bcp47.slice(0, 2);
    const native = all.filter((v) => v.lang.toLowerCase().startsWith(prefix));
    native.sort((a, b) => Number(/natural|neural|online|google/i.test(b.name)) - Number(/natural|neural|online|google/i.test(a.name)));
    return native[0] ?? null;
  }
  const voices = all.filter((v) => v.lang.toLowerCase().startsWith("en"));
  if (voices.length === 0) return null;
  const langPref: Record<VoiceAccentId, string[]> = {
    indian: ["en-in"],
    american: ["en-us"],
    british: ["en-gb"],
    neutral: ["en-us", "en-gb"],
  };
  const score = (v: SpeechSynthesisVoice) => {
    let s = 0;
    if (/natural|neural|online/i.test(v.name)) s += 10;
    if (/google/i.test(v.name)) s += 5;
    if (langPref[accent].includes(v.lang.toLowerCase())) s += 4;
    if (!v.localService) s += 1;
    return s;
  };
  return [...voices].sort((a, b) => score(b) - score(a))[0] ?? null;
}

// ---------- narrator ----------
export interface SpeakOptions {
  clipId?: string;
  /** Language of the text (defaults to English) */
  language?: AppLanguage;
  onStart?: (source: VoiceSource) => void;
  onEnd?: () => void;
}

class Narrator {
  private audio: HTMLAudioElement | null = null;
  private generation = 0;

  stop() {
    this.generation++;
    if (this.audio) {
      this.audio.pause();
      this.audio.src = "";
      this.audio = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  private playUrl(url: string, gen: number, source: VoiceSource, opts: SpeakOptions) {
    return new Promise<VoiceSource | null>((resolve, reject) => {
      if (gen !== this.generation) return resolve(null);
      const audio = new Audio(url);
      this.audio = audio;
      audio.onended = () => {
        opts.onEnd?.();
        resolve(source);
      };
      audio.onerror = () => reject(new Error("audio playback failed"));
      audio
        .play()
        .then(() => {
          if (gen !== this.generation) {
            audio.pause();
            return resolve(null);
          }
          opts.onStart?.(source);
        })
        .catch(reject);
    });
  }

  private speakBrowser(text: string, gen: number, prefs: VoicePrefs, opts: SpeakOptions) {
    const lang = opts.language ?? DEFAULT_LANGUAGE;
    return new Promise<VoiceSource | null>((resolve) => {
      if (gen !== this.generation || typeof window === "undefined" || !("speechSynthesis" in window)) {
        return resolve(null);
      }
      const u = new SpeechSynthesisUtterance(text);
      const voice = pickBrowserVoice(prefs.accent, lang);
      u.lang = languageInfo(lang).bcp47;
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang;
      }
      u.rate = 0.97;
      u.pitch = 1.0;
      u.onstart = () => opts.onStart?.("browser");
      u.onend = () => {
        opts.onEnd?.();
        resolve("browser");
      };
      u.onerror = () => resolve(null);
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    });
  }

  /**
   * Speaks text with the best available voice. Resolves with the source used,
   * or null if it was interrupted/blocked (e.g. autoplay before any user click).
   */
  async speak(text: string, opts: SpeakOptions = {}): Promise<VoiceSource | null> {
    this.stop();
    const gen = this.generation;
    const prefs = getVoicePrefs();

    if (prefs.mode !== "browser" && prefs.mode !== "ai" && opts.clipId) {
      const own = await findOwnClip(opts.clipId);
      if (gen !== this.generation) return null;
      if (own) {
        try {
          return await this.playUrl(own, gen, "own", opts);
        } catch {
          // fall through
        }
      }
    }

    if ((prefs.mode === "auto" || prefs.mode === "ai" || prefs.mode === "own") && aiVoiceAvailable()) {
      const lang = opts.language ?? DEFAULT_LANGUAGE;
      // Request every chunk at once; play them in order as soon as each one is ready.
      // One request per line: Gemini's free tier allows only a few voice requests per minute.
      const pending = [fetchAiAudio(text, prefs, lang)];
      pending.forEach((p) => p.catch(() => undefined));
      let started = false;
      let source: VoiceSource = "ai";
      try {
        for (let i = 0; i < pending.length; i++) {
          const audio = await pending[i];
          if (gen !== this.generation) return null;
          source = audio.cloned ? "clone" : "ai";
          const isLast = i === pending.length - 1;
          const played = await this.playUrl(audio.url, gen, source, {
            onStart: (s) => {
              if (!started) opts.onStart?.(s);
              started = true;
            },
            onEnd: isLast ? opts.onEnd : undefined,
          });
          if (played === null) return null;
        }
        return source;
      } catch (err) {
        if (gen !== this.generation) return null;
        // Autoplay blocked: don't fall back to robotic voice, let the UI offer a play button.
        if (err instanceof DOMException && err.name === "NotAllowedError") return null;
        if (!started && err instanceof AiVoiceError && [429, 502, 503].includes(err.status)) {
          aiUnavailableUntil = Date.now() + AI_COOLDOWN_MS;
        }
        // Part of the line was already spoken by the AI voice: don't restart it in another voice
        if (started) {
          opts.onEnd?.();
          return source;
        }
      }
    }

    return this.speakBrowser(text, gen, prefs, opts);
  }
}

let singleton: Narrator | null = null;
export function getNarrator(): Narrator {
  if (!singleton) singleton = new Narrator();
  return singleton;
}

/**
 * Minimum time to leave a line on screen. If a voice "finishes" faster than this
 * (no voice for the language, quota exhausted, audio error) the user can still read it.
 */
export function minReadMs(text: string) {
  return Math.min(16000, Math.max(4000, text.length * 45));
}

export const VOICE_SOURCE_LABEL: Record<VoiceSource, string> = {
  own: "Your recorded voice",
  clone: "Your cloned AI voice",
  ai: "AI human voice (Gemini)",
  browser: "Browser voice",
};
