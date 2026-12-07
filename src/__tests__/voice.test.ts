import { describe, expect, it } from "vitest";
import { parsePcmRate, pcm16ToWav, toPlayableWav } from "@/lib/voice/wav";
import { FEATURE_COUNT, personalizeSpeech, ROBOT_TOUR_STEPS, stepText, tourClipId } from "@/lib/tour-steps";
import { AI_VOICES, isAccentId, isAiVoiceId } from "@/lib/voice/voices";

describe("Voice narration helpers", () => {
  it("wraps raw Gemini PCM into a playable WAV with the right sample rate", () => {
    const pcm = Buffer.alloc(4800, 1);
    const wav = pcm16ToWav(pcm, 24000);
    expect(wav.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(wav.subarray(8, 12).toString("ascii")).toBe("WAVE");
    expect(wav.readUInt32LE(24)).toBe(24000);
    expect(wav.readUInt32LE(40)).toBe(pcm.length);
    expect(wav.length).toBe(44 + pcm.length);
  });

  it("passes through audio that is already WAV and converts L16 PCM", () => {
    const wav = pcm16ToWav(Buffer.alloc(10), 16000);
    expect(toPlayableWav(wav.toString("base64"), "audio/wav").equals(wav)).toBe(true);
    const converted = toPlayableWav(Buffer.alloc(10).toString("base64"), "audio/L16;codec=pcm;rate=16000");
    expect(converted.readUInt32LE(24)).toBe(16000);
    expect(parsePcmRate("audio/L16;codec=pcm")).toBe(24000);
  });

  it("personalises tour lines with the user's first name and restaurant", () => {
    const line = personalizeSpeech(ROBOT_TOUR_STEPS[0].speech.en, {
      fullName: "Tejaswanth Kondaveti",
      restaurantName: "Spice Route",
    });
    expect(line).toContain("Tejaswanth");
    expect(line).toContain("Spice Route");
    expect(line).not.toMatch(/\{name\}|\{restaurant\}/);
    expect(personalizeSpeech("Hi {name} at {restaurant}", {})).toBe("Hi Chef at your kitchen");
    expect(
      personalizeSpeech("Hi {name} at {restaurant}", { fullName: "TEJASWANTH", restaurantName: "PHD RESTARUNT" })
    ).toBe("Hi Tejaswanth at PHD Restarunt");
  });

  it("uses stable clip ids for recorded tour lines", () => {
    expect(tourClipId("intro")).toBe("tour-en-intro");
    expect(tourClipId("intro", "te")).toBe("tour-te-intro");
    expect(new Set(ROBOT_TOUR_STEPS.map((s) => tourClipId(s.id, "hi"))).size).toBe(ROBOT_TOUR_STEPS.length);
  });

  it("speaks every tour step in English, Telugu and Hindi", () => {
    for (const step of ROBOT_TOUR_STEPS) {
      for (const lang of ["en", "te", "hi"] as const) {
        const { title, speech } = stepText(step, lang, { fullName: "Teja", restaurantName: "Spice Route" });
        expect(title.length).toBeGreaterThan(0);
        expect(speech).not.toMatch(/\{(name|restaurant|count)\}/);
      }
    }
    expect(stepText(ROBOT_TOUR_STEPS[1], "te", {}).speech).toMatch(/[ఀ-౿]/);
    expect(stepText(ROBOT_TOUR_STEPS[1], "hi", {}).speech).toMatch(/[ऀ-ॿ]/);
    expect(stepText(ROBOT_TOUR_STEPS[1], "en", {}).speech).toContain(String(FEATURE_COUNT));
  });

  it("validates voice and accent ids", () => {
    expect(isAiVoiceId(AI_VOICES[0].id)).toBe(true);
    expect(isAiVoiceId("NotAVoice")).toBe(false);
    expect(isAccentId("indian")).toBe(true);
    expect(isAccentId("martian")).toBe(false);
  });

});
