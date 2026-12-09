// Gemini TTS returns either a ready WAV file or raw 16-bit PCM ("audio/L16;codec=pcm;rate=24000").
// Browsers can't play raw PCM, so wrap it in a minimal RIFF/WAV header.

export function parsePcmRate(mimeType: string): number {
  const m = /rate=(\d+)/i.exec(mimeType);
  return m ? Number(m[1]) : 24000;
}

export function pcm16ToWav(pcm: Buffer, sampleRate = 24000, channels = 1): Buffer {
  const bitsPerSample = 16;
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/** Normalises any Gemini inline audio payload into a playable WAV buffer. */
export function toPlayableWav(base64: string, mimeType: string): Buffer {
  const raw = Buffer.from(base64, "base64");
  const isWav = /wav/i.test(mimeType) || raw.subarray(0, 4).toString("ascii") === "RIFF";
  return isWav ? raw : pcm16ToWav(raw, parsePcmRate(mimeType));
}
