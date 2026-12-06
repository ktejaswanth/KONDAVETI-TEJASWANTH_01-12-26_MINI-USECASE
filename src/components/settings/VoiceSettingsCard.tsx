"use client";

import * as React from "react";
import { Download, Mic, Play, Square, Trash2, Volume2 } from "lucide-react";
import { useRestaurant } from "@/components/layout/RestaurantContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { LanguagePicker } from "@/components/ui/language-picker";
import { APP_LANGUAGES, type AppLanguage } from "@/lib/i18n/languages";
import { personalizeSpeech, ROBOT_TOUR_STEPS, stepText, tourClipId } from "@/lib/tour-steps";
import {
  deleteRecordedClip,
  getRecordedClip,
  listRecordedClipIds,
  saveRecordedClip,
} from "@/lib/voice/clip-store";
import {
  DEFAULT_VOICE_PREFS,
  getNarrator,
  getVoicePrefs,
  invalidateOwnClip,
  setVoicePrefs,
  subscribeVoicePrefs,
  VOICE_SOURCE_LABEL,
  type VoiceMode,
  type VoicePrefs,
} from "@/lib/voice/narrator";
import { AI_VOICES, VOICE_ACCENTS, type AiVoiceId, type VoiceAccentId } from "@/lib/voice/voices";

const MODE_OPTIONS: Array<{ id: VoiceMode; label: string }> = [
  { id: "auto", label: "Auto — my recordings first, then AI human voice" },
  { id: "own", label: "My recordings only (AI voice for missing lines)" },
  { id: "ai", label: "AI human voice (Gemini) only" },
  { id: "browser", label: "Browser voice (offline)" },
];

function usePrefs(): VoicePrefs {
  const cache = React.useRef<{ raw: string; value: VoicePrefs } | null>(null);
  return React.useSyncExternalStore(
    subscribeVoicePrefs,
    () => {
      const value = getVoicePrefs();
      const raw = JSON.stringify(value);
      if (cache.current?.raw !== raw) cache.current = { raw, value };
      return cache.current.value;
    },
    () => DEFAULT_VOICE_PREFS
  );
}

export function VoiceSettingsCard() {
  const { userProfile, activeRestaurant, language, setLanguage } = useRestaurant();
  // Which language's tour lines to record (defaults to the app language)
  const [recordLang, setRecordLang] = React.useState<AppLanguage | null>(null);
  const recLang = recordLang ?? language;
  const who = { fullName: userProfile?.full_name, restaurantName: activeRestaurant?.name };
  const prefs = usePrefs();
  const [recordedIds, setRecordedIds] = React.useState<string[]>([]);
  const [recordingId, setRecordingId] = React.useState<string | null>(null);
  const [previewing, setPreviewing] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);
  const recorderRef = React.useRef<MediaRecorder | null>(null);

  const refreshRecorded = React.useCallback(async () => {
    setRecordedIds(await listRecordedClipIds());
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!cancelled) await refreshRecorded();
    })();
    return () => {
      cancelled = true;
      recorderRef.current?.stop();
      getNarrator().stop();
    };
  }, [refreshRecorded]);

  const script = (text: string) =>
    personalizeSpeech(text, {
      fullName: userProfile?.full_name,
      restaurantName: activeRestaurant?.name,
    });

  async function preview(key: string, text: string, clipId?: string) {
    const narrator = getNarrator();
    if (previewing === key) {
      narrator.stop();
      setPreviewing(null);
      return;
    }
    setPreviewing(key);
    setMessage(null);
    const src = await narrator.speak(text, {
      clipId,
      language: clipId ? recLang : language,
      onStart: (s) => setMessage(`Playing: ${VOICE_SOURCE_LABEL[s]}`),
      onEnd: () => setPreviewing(null),
    });
    if (src === null) setPreviewing(null);
  }

  async function startRecording(clipId: string) {
    setMessage(null);
    try {
      getNarrator().stop();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        if (blob.size > 0) {
          await saveRecordedClip(clipId, blob);
          invalidateOwnClip(clipId);
          await refreshRecorded();
          setMessage("Saved — the tour will now use your voice for this line.");
        }
        setRecordingId(null);
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecordingId(clipId);
    } catch {
      setMessage("Microphone access was blocked. Allow the mic for this site and try again.");
      setRecordingId(null);
    }
  }

  function stopRecording() {
    recorderRef.current?.stop();
    recorderRef.current = null;
  }

  async function removeClip(clipId: string) {
    await deleteRecordedClip(clipId);
    invalidateOwnClip(clipId);
    await refreshRecorded();
  }

  async function downloadClip(clipId: string) {
    const blob = await getRecordedClip(clipId);
    if (!blob) return;
    const ext = blob.type.includes("ogg") ? "ogg" : blob.type.includes("mp4") ? "m4a" : "webm";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${clipId}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Volume2 className="h-4 w-4 text-[#2ecc71]" />
          Voice & Narration
        </CardTitle>
        <CardDescription>
          Choose how Tray, your AI guide, talks to you — a natural AI human voice, or your own recorded voice.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <LanguagePicker
          value={language}
          onChange={(l) => void setLanguage(l)}
          label="Tour & AI voice language"
          hint="Tray gives the automatic tour in this language. Also saved to your profile for the next login."
        />

        <div className="grid gap-3 md:grid-cols-3">
          <label className="text-xs text-slate-300">
            <span className="mb-1 block font-medium">Voice source</span>
            <Select value={prefs.mode} onChange={(e) => setVoicePrefs({ mode: e.target.value as VoiceMode })}>
              {MODE_OPTIONS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </Select>
          </label>
          <label className="text-xs text-slate-300">
            <span className="mb-1 block font-medium">AI voice</span>
            <Select value={prefs.aiVoice} onChange={(e) => setVoicePrefs({ aiVoice: e.target.value as AiVoiceId })}>
              {AI_VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label} — {v.description}
                </option>
              ))}
            </Select>
          </label>
          <label className="text-xs text-slate-300">
            <span className="mb-1 block font-medium">Accent</span>
            <Select value={prefs.accent} onChange={(e) => setVoicePrefs({ accent: e.target.value as VoiceAccentId })}>
              {VOICE_ACCENTS.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </Select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={() =>
              void preview(
                "sample",
                script("Hi {name}! This is how I'll sound when I walk you through {restaurant}. Pretty natural, right?")
              )
            }
          >
            {previewing === "sample" ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {previewing === "sample" ? "Stop" : "Preview AI voice"}
          </Button>
          {message && <span className="text-[11px] text-slate-400">{message}</span>}
        </div>

        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-white">Use your own voice for the guided tour</h4>
              <p className="text-[11px] text-slate-400">
                Read each line aloud and press stop. Recordings are kept in this browser. Use the download button and
                put the files in <code>public/voice/</code> to ship your voice to everyone.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Select
                aria-label="Language to record"
                value={recLang}
                onChange={(e) => setRecordLang(e.target.value as AppLanguage)}
                className="h-8 w-auto text-xs"
              >
                {APP_LANGUAGES.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.native}
                  </option>
                ))}
              </Select>
              {(() => {
                const done = ROBOT_TOUR_STEPS.filter((st) => recordedIds.includes(tourClipId(st.id, recLang))).length;
                return (
                  <Badge variant={done === ROBOT_TOUR_STEPS.length ? "success" : "default"}>
                    {done}/{ROBOT_TOUR_STEPS.length} recorded
                  </Badge>
                );
              })()}
            </div>
          </div>

          <ol className="divide-y divide-white/10 rounded-xl border border-white/10">
            {ROBOT_TOUR_STEPS.map((step) => {
              const clipId = tourClipId(step.id, recLang);
              const line = stepText(step, recLang, who);
              const has = recordedIds.includes(clipId);
              const isRec = recordingId === clipId;
              return (
                <li key={step.id} className="flex flex-wrap items-start justify-between gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      {step.stepNumber}. {line.title}
                      {has && <Badge variant="success">Your voice</Badge>}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{line.speech}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isRec ? (
                      <Button size="sm" variant="destructive" onClick={stopRecording}>
                        <Square className="h-3.5 w-3.5" /> Stop
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={recordingId !== null}
                        onClick={() => void startRecording(clipId)}
                      >
                        <Mic className="h-3.5 w-3.5 text-red-400" /> {has ? "Re-record" : "Record"}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Play ${line.title}`}
                      onClick={() => void preview(clipId, line.speech, clipId)}
                    >
                      {previewing === clipId ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    </Button>
                    {has && (
                      <>
                        <Button size="sm" variant="ghost" aria-label="Download recording" onClick={() => void downloadClip(clipId)}>
                          <Download className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="sm" variant="ghost" aria-label="Delete recording" onClick={() => void removeClip(clipId)}>
                          <Trash2 className="h-3.5 w-3.5 text-red-400" />
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </CardContent>
    </Card>
  );
}
