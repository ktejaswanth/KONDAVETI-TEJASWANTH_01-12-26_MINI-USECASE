"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Pause, Play, SkipForward, Volume2, VolumeX } from "lucide-react";
import { TourDataPanel, type DemoRunState } from "@/components/kitchen/TourDataPanel";
import { useRestaurant } from "@/components/layout/RestaurantContext";
import { APP_LANGUAGES, TOUR_UI, type AppLanguage } from "@/lib/i18n/languages";
import { setTourLive } from "@/lib/tour-live";
import { demoClipId, notifyDataChanged, TOUR_DEMOS } from "@/lib/tour-demo";
import { clearSpotlight, fillField, pressButton } from "@/lib/tour-typer";
import {
  FEATURE_COUNT,
  OVERVIEW_HOPS,
  ROBOT_TOUR_STEPS,
  stepText,
  tourClipId,
} from "@/lib/tour-steps";
import { cn } from "@/lib/utils";
import {
  getNarrator,
  minReadMs,
  prefetchNarration,
  VOICE_SOURCE_LABEL,
  type VoiceSource,
} from "@/lib/voice/narrator";

const ADVANCE_DELAY_MS = 1100;
/** Time to read the "added" result before moving on. */
const DEMO_RESULT_MS = 2400;

/** Per-step flow: first Tray explains the feature, then enters synthetic data ("data" phase). */
interface FlowState {
  stepId: string;
  phase: "explain" | "data";
  runId: number;
  narrationDone: boolean;
}

/** Rough reading time when the voice is muted, so the auto tour still moves on. */
function silentDurationMs(text: string) {
  return Math.min(22000, Math.max(5000, text.length * 55));
}

export function RobotTour() {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const {
    tourActive: tourStateActive,
    isAuthenticated,
    tourStepIndex,
    setTourStepIndex,
    completeTour,
    openAiPanel,
    closeAiPanel,
    userProfile,
    activeRestaurant,
    language,
    setLanguage,
  } = useRestaurant();

  // The guided tour belongs to the signed-in experience; never show or speak it on auth pages.
  const isAuthRoute = /^\/(login|register|forgot-password|reset-password)/.test(pathname);
  const tourActive = tourStateActive && isAuthenticated && !isAuthRoute;

  const [paused, setPaused] = React.useState(false);
  const [muted, setMuted] = React.useState(false);
  const [speaking, setSpeaking] = React.useState(false);
  const [preparing, setPreparing] = React.useState(false);
  const [voiceSource, setVoiceSource] = React.useState<VoiceSource | null>(null);
  const [needsTap, setNeedsTap] = React.useState(false);
  const [replayNonce, setReplayNonce] = React.useState(0);
  const [flowState, setFlowState] = React.useState<FlowState>({
    stepId: "",
    phase: "explain",
    runId: 0,
    narrationDone: false,
  });
  const [demoRun, setDemoRun] = React.useState<DemoRunState | null>(null);
  const demoKeyRef = React.useRef<string | null>(null);
  const liveKeyRef = React.useRef<string | null>(null);

  const total = ROBOT_TOUR_STEPS.length;
  const step = ROBOT_TOUR_STEPS[Math.min(tourStepIndex, total - 1)] || ROBOT_TOUR_STEPS[0];
  const isLast = tourStepIndex >= total - 1;
  const ui = TOUR_UI[language];
  const who = React.useMemo(
    () => ({ fullName: userProfile?.full_name, restaurantName: activeRestaurant?.name }),
    [userProfile?.full_name, activeRestaurant?.name]
  );
  const { title, speech: featureSpeech } = stepText(step, language, who);
  const demo = TOUR_DEMOS[step.id];
  const flow: FlowState =
    flowState.stepId === step.id ? flowState : { stepId: step.id, phase: "explain", runId: 0, narrationDone: false };
  const phase = flow.phase;
  const demoKey = `${step.id}:${flow.runId}`;
  const speech = phase === "data" && demo ? demo.speech[language] || demo.speech.en : featureSpeech;
  const activeDemoRun = phase === "data" && demoRun?.key === demoKey ? demoRun : null;

  const enterDataPhase = React.useCallback(() => {
    setFlowState((f) => ({
      stepId: step.id,
      phase: "data",
      runId: (f.stepId === step.id ? f.runId : 0) + 1,
      narrationDone: false,
    }));
  }, [step.id]);
  const markNarrationDone = React.useCallback(() => {
    setFlowState((f) => (f.stepId === step.id ? { ...f, narrationDone: true } : f));
  }, [step.id]);
  const targetRoute = step.route ?? "/";
  const onTargetPage = pathname === targetRoute;

  const finish = React.useCallback(async () => {
    getNarrator().stop();
    setTourLive({ speaking: false, spotOverride: null });
    closeAiPanel();
    await completeTour();
    router.push("/");
  }, [closeAiPanel, completeTour, router]);

  const goTo = React.useCallback(
    (idx: number) => {
      if (idx < 0) return;
      if (idx >= total) {
        void finish();
        return;
      }
      setTourStepIndex(idx);
    },
    [finish, setTourStepIndex, total]
  );

  // 1) Each step opens its own page automatically (home for intro/overview/outro)
  React.useEffect(() => {
    if (!tourActive) return;
    if (pathname !== targetRoute) router.push(targetRoute);
    // Dev builds compile pages on first visit and a navigation can get dropped: retry once
    const retry = window.setTimeout(() => {
      if (window.location.pathname !== targetRoute) router.push(targetRoute);
    }, 3000);
    return () => window.clearTimeout(retry);
    // only react to step changes, not to every pathname change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tourActive, step.id]);

  // 2) AI Assistant step opens the chat panel
  React.useEffect(() => {
    if (!tourActive || !step.opensAiPanel) return;
    const t = window.setTimeout(() => openAiPanel("chat"), 500);
    return () => {
      window.clearTimeout(t);
      closeAiPanel();
    };
  }, [tourActive, step.opensAiPanel, step.id, openAiPanel, closeAiPanel]);

  // 3) Overview: robot walks around the kitchen stations while talking
  React.useEffect(() => {
    if (!tourActive || step.kind !== "overview" || paused) {
      setTourLive({ spotOverride: null });
      return;
    }
    let i = 0;
    setTourLive({ spotOverride: OVERVIEW_HOPS[0] });
    const iv = window.setInterval(() => {
      i = Math.min(i + 1, OVERVIEW_HOPS.length - 1);
      setTourLive({ spotOverride: OVERVIEW_HOPS[i] });
    }, 3200);
    return () => {
      window.clearInterval(iv);
      setTourLive({ spotOverride: null });
    };
  }, [tourActive, step.kind, step.id, paused]);

  // 4) Narrate in the chosen language, then auto-advance to the next feature
  React.useEffect(() => {
    const narrator = getNarrator();
    if (!tourActive || paused) {
      narrator.stop();
      return;
    }

    let cancelled = false;
    let advanceTimer: number | undefined;
    const scheduleNext = (delay: number) => {
      advanceTimer = window.setTimeout(() => {
        if (!cancelled) goTo(tourStepIndex + 1);
      }, delay);
    };

    const inData = phase === "data" && !!demo;
    const hasDemo = phase === "explain" && !!demo;
    let phaseTimer: number | undefined;
    // After the feature line: switch to entering data; after the data line: mark narration done
    const finishLine = (delay: number) => {
      if (inData) {
        phaseTimer = window.setTimeout(() => !cancelled && markNarrationDone(), Math.max(200, delay - ADVANCE_DELAY_MS));
      } else if (hasDemo) {
        phaseTimer = window.setTimeout(() => !cancelled && enterDataPhase(), Math.max(500, delay - ADVANCE_DELAY_MS));
      } else {
        scheduleNext(delay);
      }
    };

    if (muted) {
      narrator.stop();
      finishLine(silentDurationMs(speech));
    } else {
      const startedAt = Date.now();
      (async () => {
        setNeedsTap(false);
        setPreparing(true);
        const source = await narrator.speak(speech, {
          clipId: inData ? demoClipId(step.id, language) : tourClipId(step.id, language),
          language,
          onStart: (src) => {
            if (cancelled) return;
            setVoiceSource(src);
            setPreparing(false);
            setSpeaking(true);
            setTourLive({ speaking: true });
          },
          onEnd: () => {
            if (cancelled) return;
            setSpeaking(false);
            setTourLive({ speaking: false });
            // If the voice ended suspiciously fast (e.g. no voice for this language), allow reading time
            finishLine(Math.max(ADVANCE_DELAY_MS, minReadMs(speech) - (Date.now() - startedAt)));
          },
        });
        if (cancelled) return;
        setPreparing(false);
        if (source === null) {
          // Browser blocked audio until the user interacts: wait for a tap
          setSpeaking(false);
          setNeedsTap(true);
        }
      })();
    }

    // Warm up the next line so it starts without a pause
    if (hasDemo) {
      prefetchNarration(demo.speech[language] || demo.speech.en, demoClipId(step.id, language), language);
    } else {
      const next = ROBOT_TOUR_STEPS[tourStepIndex + 1];
      if (next) prefetchNarration(stepText(next, language, who).speech, tourClipId(next.id, language), language);
    }

    return () => {
      cancelled = true;
      if (advanceTimer) window.clearTimeout(advanceTimer);
      if (phaseTimer) window.clearTimeout(phaseTimer);
      setSpeaking(false);
      setPreparing(false);
      setTourLive({ speaking: false });
      narrator.stop();
    };
  }, [tourActive, paused, muted, step.id, speech, language, tourStepIndex, goTo, who, replayNonce, phase, demo, enterDataPhase, markNarrationDone]);

  // 5) Data phase: type the synthetic data into the page's real form, then press its own button
  React.useEffect(() => {
    liveKeyRef.current = tourActive && phase === "data" ? demoKey : null;
    if (liveKeyRef.current === null) clearSpotlight();
  }, [tourActive, phase, demoKey]);

  React.useEffect(() => () => clearSpotlight(), []);

  React.useEffect(() => {
    if (!tourActive || phase !== "data" || !demo) return;
    // Run once per entry into the data phase (also under React StrictMode double effects)
    if (demoKeyRef.current === demoKey) return;
    demoKeyRef.current = demoKey;
    const key = demoKey;
    const alive = () => liveKeyRef.current === key;
    const update = (patch: Partial<DemoRunState>) =>
      setDemoRun((prev) => (prev && prev.key === key ? { ...prev, ...patch } : prev));

    setDemoRun({ key, status: "planning", current: null, index: 0, total: 0 });
    void (async () => {
      try {
        const plan = await demo.plan();
        if (!alive()) return;
        update({ status: "filling", total: plan.actions.length });
        let pressedButton = false;
        for (let i = 0; i < plan.actions.length; i++) {
          const action = plan.actions[i];
          if (!alive()) return;
          update({
            index: i,
            current: { label: action.label, meaning: action.meaning, isButton: action.kind === "submit" },
          });
          if (action.kind === "fill") {
            await fillField(action, alive);
          } else {
            await pressButton(action, alive);
            pressedButton = true;
          }
        }
        clearSpotlight();
        if (!alive()) return;
        if (pressedButton) notifyDataChanged();
        update({ status: "done", current: null, result: plan.done });
      } catch (err) {
        clearSpotlight();
        if (alive()) update({ status: "error", current: null, error: err instanceof Error ? err.message : "Could not fill the form" });
      }
    })();
  }, [tourActive, phase, demo, demoKey]);

  // 6) Move on once the data line is spoken and the sample data is in
  const demoFinished = activeDemoRun?.status === "done" || activeDemoRun?.status === "error";
  React.useEffect(() => {
    if (!tourActive || paused || phase !== "data" || !flow.narrationDone || !demoFinished) return;
    const t = window.setTimeout(() => goTo(tourStepIndex + 1), DEMO_RESULT_MS);
    return () => window.clearTimeout(t);
  }, [tourActive, paused, phase, flow.narrationDone, demoFinished, goTo, tourStepIndex]);

  React.useEffect(() => {
    if (!tourActive) setTourLive({ speaking: false, spotOverride: null });
  }, [tourActive]);

  if (!tourActive) return null;

  const showPageRobot = pathname !== "/";
  const progressLabel =
    step.kind === "feature" && step.featureNumber
      ? `${ui.step(step.stepNumber, total)} · ${step.featureNumber}/${FEATURE_COUNT}`
      : ui.step(step.stepNumber, total);

  return (
    <div
      role="region"
      aria-label="Guided Kitchen Tour"
      lang={APP_LANGUAGES.find((l) => l.id === language)?.bcp47}
      className={cn(
        "fixed bottom-4 z-50 transition-all duration-500",
        phase === "data" && demo
          ? "right-4 w-[min(94vw,460px)]"
          : "left-1/2 w-[min(94vw,680px)] -translate-x-1/2"
      )}
    >
      {/* Animated robot guide riding on the dock while touring the pages */}
      {showPageRobot && (
        <div key={step.id} className="tt-enter pointer-events-none absolute -top-[118px] left-3 h-[130px] w-[115px]">
          {speaking && <span className="absolute inset-4 animate-pulse rounded-full bg-[#2ecc71]/35 blur-2xl" />}
          <span className={cn("tt-robot absolute inset-0 block", speaking && "tt-robot-talking")}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/tray-robot.webp" alt="Tray, the AI guide" className="h-full w-full object-contain drop-shadow-[0_10px_20px_rgba(0,0,0,0.7)]" />
          </span>
        </div>
      )}

      <div className="rounded-2xl border border-[#2ecc71]/45 bg-[#09140f]/94 p-4 text-slate-100 shadow-[0_16px_48px_rgba(0,0,0,0.65)] backdrop-blur-xl">
        <div className={cn("flex flex-wrap items-center justify-between gap-2", showPageRobot && "pl-[112px]")}>
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#4ade80]">{progressLabel}</div>
            <div className="truncate text-sm font-bold text-white">{title}</div>
          </div>
          <div className="flex items-center gap-1">
            <select
              aria-label={ui.language}
              value={language}
              onChange={(e) => void setLanguage(e.target.value as AppLanguage)}
              className="h-7 rounded-lg border border-white/15 bg-[#0d1a13] px-1.5 text-[11px] text-slate-200 cursor-pointer"
            >
              {APP_LANGUAGES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.native}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? "Unmute robot voice" : "Mute robot voice"}
              className="rounded-lg border border-white/15 bg-white/[0.05] p-1.5 text-slate-300 hover:text-white cursor-pointer"
            >
              {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5 text-[#2ecc71]" />}
            </button>
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? ui.resume : ui.pause}
              title={paused ? ui.resume : ui.pause}
              className="rounded-lg border border-white/15 bg-white/[0.05] p-1.5 text-slate-300 hover:text-white cursor-pointer"
            >
              {paused ? <Play className="h-3.5 w-3.5 text-[#2ecc71]" /> : <Pause className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => void finish()}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              <SkipForward className="h-3 w-3" />
              {ui.skip}
            </button>
          </div>
        </div>

        <p
          className={cn(
            "mt-2 overflow-y-auto leading-relaxed text-slate-200",
            phase === "data" && demo ? "max-h-16 text-[12px]" : "max-h-28 text-[13px]"
          )}
        >
          {speech}
        </p>

        {phase === "data" && demo && (
          <TourDataPanel
            heading={demo.heading[language] || demo.heading.en}
            run={activeDemoRun}
          />
        )}

        <div className="mt-1.5 flex min-h-[18px] flex-wrap items-center gap-2 text-[10px] text-slate-400" aria-live="polite">
          {needsTap && !muted && !paused ? (
            <button
              type="button"
              onClick={() => setReplayNonce((n) => n + 1)}
              className="inline-flex items-center gap-1 rounded-full border border-[#2ecc71]/45 bg-[#2ecc71]/12 px-2 py-0.5 font-semibold text-[#86efac] hover:bg-[#2ecc71]/20 cursor-pointer"
            >
              <Play className="h-3 w-3" /> {ui.tapToHear}
            </button>
          ) : paused ? (
            <span>{ui.pause} ·</span>
          ) : preparing && !muted ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 animate-spin rounded-full border border-[#2ecc71]/30 border-t-[#2ecc71]" />
              {ui.preparing}
            </span>
          ) : speaking && voiceSource ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="flex items-end gap-[2px]" aria-hidden="true">
                {[0, 1, 2, 3].map((i) => (
                  <span
                    key={i}
                    className="w-[3px] animate-pulse rounded-sm bg-[#2ecc71]"
                    style={{ height: `${6 + ((i * 5) % 9)}px`, animationDelay: `${i * 120}ms` }}
                  />
                ))}
              </span>
              {VOICE_SOURCE_LABEL[voiceSource]}
            </span>
          ) : voiceSource ? (
            <button
              type="button"
              onClick={() => setReplayNonce((n) => n + 1)}
              className="underline decoration-dotted hover:text-slate-200 cursor-pointer"
            >
              {ui.replay} · {VOICE_SOURCE_LABEL[voiceSource]}
            </button>
          ) : null}
          {!onTargetPage && (
            <button
              type="button"
              onClick={() => router.push(targetRoute)}
              className="text-[#86efac] underline decoration-dotted hover:text-white cursor-pointer"
            >
              → {targetRoute}
            </button>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1" aria-label="Tour progress">
            {ROBOT_TOUR_STEPS.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                aria-label={`Jump to step ${idx + 1}`}
                onClick={() => goTo(idx)}
                className={cn(
                  "h-1.5 rounded-full transition-all cursor-pointer",
                  idx === tourStepIndex ? "w-5 bg-[#2ecc71]" : idx < tourStepIndex ? "w-1.5 bg-[#2ecc71]/55" : "w-1.5 bg-white/20"
                )}
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => goTo(tourStepIndex - 1)}
              disabled={tourStepIndex === 0}
              className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              {ui.back}
            </button>
            <button
              type="button"
              onClick={() => goTo(tourStepIndex + 1)}
              className="inline-flex items-center gap-1 rounded-xl bg-[#2ecc71] px-3.5 py-1.5 text-xs font-semibold text-[#051a0d] hover:bg-[#3ee082] cursor-pointer"
            >
              {isLast ? ui.finish : ui.next}
              {!isLast && <ChevronRight className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
