// Shared (client + server) voice catalogue for TrayTrack narration.
// Gemini prebuilt voices: https://ai.google.dev/gemini-api/docs/speech-generation

export const AI_VOICES = [
  { id: "Kore", label: "Kore", description: "Warm, confident female voice" },
  { id: "Aoede", label: "Aoede", description: "Light, breezy female voice" },
  { id: "Leda", label: "Leda", description: "Young, friendly female voice" },
  { id: "Puck", label: "Puck", description: "Upbeat, cheerful male voice" },
  { id: "Charon", label: "Charon", description: "Calm, informative male voice" },
  { id: "Orus", label: "Orus", description: "Firm, clear male voice" },
  { id: "Fenrir", label: "Fenrir", description: "Excited, energetic male voice" },
  { id: "Zephyr", label: "Zephyr", description: "Bright, natural female voice" },
] as const;

export type AiVoiceId = (typeof AI_VOICES)[number]["id"];

export const VOICE_ACCENTS = [
  { id: "indian", label: "Indian English", prompt: "in a natural Indian English accent" },
  { id: "neutral", label: "Neutral", prompt: "in a clear, neutral accent" },
  { id: "american", label: "American", prompt: "in a natural American English accent" },
  { id: "british", label: "British", prompt: "in a natural British English accent" },
] as const;

export type VoiceAccentId = (typeof VOICE_ACCENTS)[number]["id"];

// Male default to match the owner's own voice and the guide persona ("Tray")
export const DEFAULT_AI_VOICE: AiVoiceId = "Puck";
export const DEFAULT_ACCENT: VoiceAccentId = "indian";

export function isAiVoiceId(v: unknown): v is AiVoiceId {
  return typeof v === "string" && AI_VOICES.some((x) => x.id === v);
}

export function isAccentId(v: unknown): v is VoiceAccentId {
  return typeof v === "string" && VOICE_ACCENTS.some((x) => x.id === v);
}
