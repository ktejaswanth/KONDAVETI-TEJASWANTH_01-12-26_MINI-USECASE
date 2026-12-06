import { NextResponse } from "next/server";
import { readdir } from "node:fs/promises";
import path from "node:path";

const AUDIO_EXT = /\.(mp3|m4a|wav|webm|ogg)$/i;

/**
 * GET /api/v1/voice/clips — lists the narration clips placed in public/voice/,
 * so the client can pick the user's own recordings without probing for 404s.
 * Returns { clips: { "tour-intro": "/voice/tour-intro.mp3", ... } }.
 */
export async function GET() {
  const clips: Record<string, string> = {};
  try {
    const dir = path.join(process.cwd(), "public", "voice");
    for (const file of await readdir(dir)) {
      if (!AUDIO_EXT.test(file)) continue;
      const id = file.replace(AUDIO_EXT, "");
      if (!clips[id]) clips[id] = `/voice/${encodeURIComponent(file)}`;
    }
  } catch {
    // folder missing on this deployment: no shipped clips
  }
  return NextResponse.json({ clips }, { headers: { "Cache-Control": "public, max-age=300" } });
}
