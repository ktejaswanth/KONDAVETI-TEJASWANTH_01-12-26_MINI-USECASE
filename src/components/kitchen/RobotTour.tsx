"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Bot,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Pause,
  Play,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { ROBOT_TOUR_STEPS } from "@/lib/tour-steps";
import { cn } from "@/lib/utils";
import { useRestaurant } from "@/components/layout/RestaurantContext";

export function RobotTour() {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const {
    tourActive,
    tourStepIndex,
    setTourStepIndex,
    completeTour,
    openAiPanel,
    closeAiPanel,
  } = useRestaurant();

  const [paused, setPaused] = React.useState(false);
  const [muted, setMuted] = React.useState(false);

  const step = ROBOT_TOUR_STEPS[tourStepIndex] || ROBOT_TOUR_STEPS[0];
  const isLast = tourStepIndex >= ROBOT_TOUR_STEPS.length - 1;
  const isOnStepRoute = Boolean(step.route && pathname === step.route);

  // Optional Web Speech API narration
  React.useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();

    if (!tourActive || paused || muted) return;

    const utterance = new SpeechSynthesisUtterance(step.speech);
    utterance.rate = 1.02;
    utterance.pitch = 1.04;
    window.speechSynthesis.speak(utterance);

    return () => {
      window.speechSynthesis.cancel();
    };
  }, [tourActive, paused, muted, step.id, step.speech]);

  // On final step (step 8), briefly open AI Assistant panel on desktop so user sees all 9 AI tools
  React.useEffect(() => {
    if (tourActive && step.opensAiPanel && pathname === "/") {
      const t = window.setTimeout(() => openAiPanel("chat"), 650);
      return () => window.clearTimeout(t);
    }
  }, [tourActive, step.opensAiPanel, pathname, openAiPanel]);

  if (!tourActive) return null;

  async function handleFinishOrSkip() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    closeAiPanel();
    await completeTour();
    if (pathname !== "/") {
      router.push("/");
    }
  }

  function handleBack() {
    if (tourStepIndex <= 0) return;
    closeAiPanel();
    const prevIdx = tourStepIndex - 1;
    setTourStepIndex(prevIdx);
    if (pathname !== "/") {
      router.push("/");
    }
  }

  async function handleNext() {
    if (isLast) {
      await handleFinishOrSkip();
      return;
    }

    // Step 2 (Refrigerator): if currently on '/', first open the Inventory page behind spotlight overlay
    if (step.id === "refrigerator" && pathname === "/" && step.route) {
      router.push(step.route);
      return;
    }

    const nextIdx = tourStepIndex + 1;
    setTourStepIndex(nextIdx);
    if (pathname !== "/") {
      router.push("/");
    }
  }

  function handleInspectPage() {
    if (!step.route) return;
    if (pathname === step.route) {
      router.push("/");
    } else {
      router.push(step.route);
    }
  }

  return (
    <>
      {/* Spotlight highlight cards when viewing an actual route during tour */}
      {isOnStepRoute && step.pageHighlights && step.pageHighlights.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-40 bg-black/45 backdrop-blur-[1px]">
          <div className="pointer-events-auto mx-auto mt-20 max-w-2xl px-4">
            <div className="rounded-2xl border border-[#2ecc71]/55 bg-[#0a1610]/95 p-4 shadow-[0_0_40px_rgba(46,204,113,0.28)]">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#2ecc71]">
                  Spotlight on {step.title}
                </span>
                <button
                  type="button"
                  onClick={() => router.push("/")}
                  className="text-[11px] font-medium text-slate-300 hover:text-white underline cursor-pointer"
                >
                  Return to 3D Kitchen
                </button>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {step.pageHighlights.map((hl) => (
                  <div
                    key={hl.title}
                    className="rounded-xl border border-white/12 bg-white/[0.04] p-3"
                  >
                    <div className="text-xs font-semibold text-white">{hl.title}</div>
                    <div className="mt-1 text-[11px] text-slate-300 leading-relaxed">
                      {hl.detail}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Compact Tour Control Dock (bottom-center/left so 3D scene stays visible) */}
      <div
        role="region"
        aria-label="Guided Kitchen Tour"
        className="fixed bottom-4 left-1/2 z-50 w-[min(94vw,640px)] -translate-x-1/2 rounded-2xl border border-[#2ecc71]/45 bg-[#09140f]/92 p-4 text-slate-100 shadow-[0_16px_48px_rgba(0,0,0,0.65)] backdrop-blur-xl"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#2ecc71]/40 bg-[#2ecc71]/15 text-[#2ecc71]">
            <Bot className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-white">
                Step {step.stepNumber} of {ROBOT_TOUR_STEPS.length} — {step.title}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? "Unmute robot voice" : "Mute robot voice"}
                  title={muted ? "Unmute voice" : "Mute voice"}
                  className="rounded-lg border border-white/15 bg-white/[0.05] p-1.5 text-slate-300 hover:text-white cursor-pointer"
                >
                  {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5 text-[#2ecc71]" />}
                </button>
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  aria-label={paused ? "Resume tour" : "Pause tour"}
                  title={paused ? "Resume" : "Pause"}
                  className="rounded-lg border border-white/15 bg-white/[0.05] p-1.5 text-slate-300 hover:text-white cursor-pointer"
                >
                  {paused ? <Play className="h-3.5 w-3.5 text-[#2ecc71]" /> : <Pause className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => void handleFinishOrSkip()}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer"
                >
                  <SkipForward className="h-3 w-3" />
                  Skip tour
                </button>
              </div>
            </div>

            <p className="mt-1.5 text-xs leading-relaxed text-slate-200">{step.speech}</p>

            {/* Progress dots + navigation */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5" aria-label="Tour progress">
                {ROBOT_TOUR_STEPS.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-label={`Jump to step ${idx + 1}`}
                    onClick={() => {
                      closeAiPanel();
                      setTourStepIndex(idx);
                      if (pathname !== "/") router.push("/");
                    }}
                    className={cn(
                      "h-2 rounded-full transition-all cursor-pointer",
                      idx === tourStepIndex
                        ? "w-5 bg-[#2ecc71]"
                        : idx < tourStepIndex
                          ? "w-2 bg-[#2ecc71]/55"
                          : "w-2 bg-white/20"
                    )}
                  />
                ))}
              </div>

              <div className="flex items-center gap-2">
                {step.route && (
                  <button
                    type="button"
                    onClick={handleInspectPage}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#2ecc71]/40 bg-[#2ecc71]/12 px-2.5 py-1.5 text-[11px] font-medium text-[#86efac] hover:bg-[#2ecc71]/20 cursor-pointer"
                  >
                    <ExternalLink className="h-3 w-3" />
                    {isOnStepRoute ? "Back to Kitchen" : "Inspect Page"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleBack}
                  disabled={tourStepIndex === 0}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => void handleNext()}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#2ecc71] px-3.5 py-1.5 text-xs font-semibold text-[#051a0d] hover:bg-[#3ee082] cursor-pointer"
                >
                  {isLast
                    ? "Finish"
                    : step.id === "refrigerator" && pathname === "/"
                      ? "Open Inventory"
                      : "Next"}
                  {!isLast && <ChevronRight className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
