#!/usr/bin/env node
// Creates the tour guide's cloned voice from the owner's recordings (ElevenLabs Instant Voice Cloning)
// and saves the new voice ID as ELEVENLABS_VOICE_ID in .env.local.
//
//   npm run voice:clone                     -> uses every audio file in voice-samples/
//   npm run voice:clone -- a.m4a b.mp3      -> uses the given files
//
// Needs ELEVENLABS_API_KEY in .env.local (an ElevenLabs plan that includes voice cloning).
// Tips for a better clone: 1–3 minutes total, one speaker, quiet room, natural speaking pace,
// and include both English and Telugu speech if you want both languages to sound like you.

import { readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const ENV_FILE = path.join(ROOT, ".env.local");
const SAMPLES_DIR = path.join(ROOT, "voice-samples");
const AUDIO = { ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".aac": "audio/aac", ".wav": "audio/wav", ".ogg": "audio/ogg", ".webm": "audio/webm", ".flac": "audio/flac" };

function readEnv(text) {
  const env = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return env;
}

async function main() {
  const envText = existsSync(ENV_FILE) ? await readFile(ENV_FILE, "utf8") : "";
  const env = { ...readEnv(envText), ...process.env };
  const apiKey = env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    console.error("ELEVENLABS_API_KEY is missing. Add it to .env.local (elevenlabs.io → Profile → API keys) and run again.");
    process.exit(1);
  }

  let files = process.argv.slice(2);
  if (files.length === 0) {
    if (!existsSync(SAMPLES_DIR)) {
      console.error(`No samples: put your recordings in ${SAMPLES_DIR}`);
      process.exit(1);
    }
    files = (await readdir(SAMPLES_DIR)).filter((f) => AUDIO[path.extname(f).toLowerCase()]).map((f) => path.join(SAMPLES_DIR, f));
  }
  if (files.length === 0) {
    console.error("No audio files found (mp3, m4a, aac, wav, ogg, webm, flac).");
    process.exit(1);
  }

  const form = new FormData();
  form.append("name", env.ELEVENLABS_VOICE_NAME || "TrayTrack Guide (owner voice)");
  form.append("description", "Owner's own voice for the TrayTrack guided tour (English, Telugu, Hindi).");
  form.append("remove_background_noise", "true");
  form.append("labels", JSON.stringify({ use: "narration", languages: "en,te,hi" }));
  for (const file of files) {
    const type = AUDIO[path.extname(file).toLowerCase()] || "application/octet-stream";
    form.append("files", new Blob([await readFile(file)], { type }), path.basename(file));
    console.log(`  + ${path.basename(file)}`);
  }

  console.log("Creating the voice clone on ElevenLabs…");
  const res = await fetch("https://api.elevenlabs.io/v1/voices/add", {
    method: "POST",
    headers: { "xi-api-key": apiKey },
    body: form,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.voice_id) {
    console.error(`ElevenLabs returned ${res.status}:`, JSON.stringify(json.detail || json));
    process.exit(1);
  }

  const line = `ELEVENLABS_VOICE_ID=${json.voice_id}`;
  const next = /^ELEVENLABS_VOICE_ID=.*$/m.test(envText)
    ? envText.replace(/^ELEVENLABS_VOICE_ID=.*$/m, line)
    : `${envText.replace(/\s*$/, "")}\n${line}\n`;
  await writeFile(ENV_FILE, next);
  console.log(`Voice clone created: ${json.voice_id}`);
  console.log("Saved to .env.local. Restart `npm run dev` — the tour now speaks English, Telugu and Hindi in your voice.");
  console.log("On Vercel, add ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID to the project's environment variables too.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
