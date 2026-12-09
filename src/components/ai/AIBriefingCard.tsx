"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Loader2,
  MessageCircle,
  RefreshCw,
  Sparkles,
  Square,
  Volume2,
  X,
} from "lucide-react";
import { useOptionalRestaurant } from "@/components/layout/RestaurantContext";
import { cn } from "@/lib/utils";
import { getNarrator, VOICE_SOURCE_LABEL, type VoiceSource } from "@/lib/voice/narrator";
import type { AiBriefing } from "@/app/api/v1/ai/briefing/route";

const STATUS_STYLE: Record<AiBriefing["status"], { label: string; cls: string }> = {
  good: { label: "On track", cls: "border-[#2ecc71]/45 bg-[#2ecc71]/15 text-[#86efac]" },
  watch: { label: "Keep an eye", cls: "border-amber-400/45 bg-amber-400/12 text-amber-200" },
  action: { label: "Needs action", cls: "border-red-400/45 bg-red-500/12 text-red-200" },
};

function timeAgo(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  return `${Math.round(mins / 60)} h ago`;
}

export function AIBriefingCard({
  variant = "full",
  className,
  onClose,
}: {
  variant?: "full" | "compact";
  className?: string;
  /** Shows a close (×) button that hides the card */
  onClose?: () => void;
}) {
  const ctx = useOptionalRestaurant();
  const restaurantId = ctx?.activeRestaurant?.id;
  const [data, setData] = React.useState<AiBriefing | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [speaking, setSpeaking] = React.useState(false);
  const [voice, setVoice] = React.useState<VoiceSource | null>(null);
  const [expanded, setExpanded] = React.useState(variant === "full");

  const load = React.useCallback(
    async (refresh = false) => {
      if (!restaurantId) return;
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/v1/ai/briefing?restaurantId=${restaurantId}${refresh ? "&refresh=1" : ""}`,
          { cache: "no-store" }
        );
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "AI briefing unavailable");
        setData(json);
      } catch (err) {
        setError(err instanceof Error ? err.message : "AI briefing unavailable");
      } finally {
        setLoading(false);
      }
    },
    [restaurantId]
  );

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!cancelled) await load(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  React.useEffect(() => () => getNarrator().stop(), []);

  async function toggleListen() {
    const narrator = getNarrator();
    if (speaking) {
      narrator.stop();
      setSpeaking(false);
      return;
    }
    if (!data) return;
    setSpeaking(true);
    const src = await narrator.speak(data.spokenSummary, {
      onStart: (s) => setVoice(s),
      onEnd: () => setSpeaking(false),
    });
    if (src === null) setSpeaking(false);
  }

  if (!restaurantId) return null;

  const status = data ? STATUS_STYLE[data.status] : null;
  const compact = variant === "compact";

  return (
    <section
      aria-label="AI daily briefing"
      className={cn(
        "relative overflow-hidden rounded-2xl border border-[#2ecc71]/35 bg-gradient-to-br from-[#0b1d14]/95 via-[#0a1510]/95 to-[#08110d]/95 text-slate-100 shadow-[0_0_40px_rgba(46,204,113,0.12)] backdrop-blur-xl",
        compact ? "p-3.5" : "p-5",
        className
      )}
    >
      {/* animated AI glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full bg-[#2ecc71]/20 blur-3xl animate-pulse"
      />

      <div className="relative flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#2ecc71]/20 text-[#4ade80]">
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#4ade80]">
              AI Daily Briefing
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#2ecc71] opacity-75" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#2ecc71]" />
              </span>
            </div>
            <div className="text-[10px] text-slate-400">
              {data
                ? `${data.source === "gemini" ? `Gemini · ${data.modelId ?? "live"}` : "Rule-based (AI offline)"} · ${timeAgo(data.generatedAt)}`
                : "Reading your kitchen data…"}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {status && (
            <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-semibold", status.cls)}>
              {status.label}
            </span>
          )}
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={loading}
            aria-label="Regenerate AI briefing"
            title="Regenerate with latest data"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={() => {
                getNarrator().stop();
                onClose();
              }}
              aria-label="Close AI briefing"
              title="Close"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="relative mt-3">
        {loading && !data ? (
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2ecc71]" />
            Tray is analysing waste, stock and sales…
          </div>
        ) : error && !data ? (
          <p className="text-xs text-amber-200">{error}</p>
        ) : data ? (
          <>
            <h3 className={cn("font-bold text-white", compact ? "text-sm" : "text-lg")}>{data.headline}</h3>
            {(expanded || !compact) && (
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{data.spokenSummary}</p>
            )}

            {(expanded || !compact) && data.actions.length > 0 && (
              <ul className={cn("mt-3 grid gap-2", !compact && "sm:grid-cols-3")}>
                {data.actions.map((a) => {
                  const inner = (
                    <>
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-white">
                        {a.title}
                        {a.href && <ArrowRight className="h-3 w-3 shrink-0 text-[#4ade80]" />}
                      </div>
                      <div className="mt-0.5 text-[11px] leading-snug text-slate-400">{a.detail}</div>
                    </>
                  );
                  return (
                    <li key={a.title}>
                      {a.href ? (
                        <Link
                          href={a.href}
                          className="block rounded-xl border border-white/10 bg-white/[0.04] p-2.5 hover:border-[#2ecc71]/45 hover:bg-[#2ecc71]/10"
                        >
                          {inner}
                        </Link>
                      ) : (
                        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5">{inner}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void toggleListen()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#2ecc71] px-3 py-1.5 text-[11px] font-semibold text-[#051a0d] hover:bg-[#3ee082] cursor-pointer"
              >
                {speaking ? <Square className="h-3 w-3" /> : <Volume2 className="h-3.5 w-3.5" />}
                {speaking ? "Stop" : "Listen"}
              </button>
              <button
                type="button"
                onClick={() => ctx?.openAiPanel("chat")}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-[11px] font-medium text-slate-200 hover:border-[#2ecc71]/45 hover:text-white cursor-pointer"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                Ask Tray
              </button>
              {compact && (
                <button
                  type="button"
                  onClick={() => setExpanded((e) => !e)}
                  className="text-[11px] text-slate-400 underline decoration-dotted hover:text-white cursor-pointer"
                >
                  {expanded ? "Less" : "More"}
                </button>
              )}
              {speaking && voice && (
                <span className="text-[10px] text-slate-400">{VOICE_SOURCE_LABEL[voice]}</span>
              )}
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
