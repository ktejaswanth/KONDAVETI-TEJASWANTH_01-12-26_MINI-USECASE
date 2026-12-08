"use client";

import { AlertTriangle, CheckCircle2, Database, Loader2, MousePointerClick } from "lucide-react";

export interface DemoRunState {
  key: string;
  status: "planning" | "filling" | "done" | "error";
  /** The field / button Tray is working on right now (shown highlighted on the page) */
  current: { label: string; meaning: string; isButton: boolean } | null;
  index: number;
  total: number;
  result?: string;
  error?: string;
}

/**
 * Small status card while Tray fills the page's real form: which field it's on and when it's saved.
 */
export function TourDataPanel({
  heading,
  run,
}: {
  heading: string;
  run: DemoRunState | null;
}) {
  return (
    <div className="mt-2 rounded-xl border border-[#2ecc71]/30 bg-[#0d1d15] p-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#86efac]">
          <Database className="h-3.5 w-3.5" />
          {heading}
        </div>
        <span className="rounded-full border border-amber-300/30 bg-amber-400/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-200">
          synthetic data
        </span>
      </div>

      <div className="mt-2 text-[11px]" aria-live="polite">
        {!run || run.status === "planning" ? (
          <span className="inline-flex items-center gap-1.5 text-slate-400">
            <Loader2 className="h-3 w-3 animate-spin" /> Getting the form ready…
          </span>
        ) : run.status === "filling" && run.current ? (
          <div className="flex items-start gap-1.5 text-slate-200">
            {run.current.isButton ? (
              <MousePointerClick className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2ecc71]" />
            ) : (
              <Loader2 className="mt-0.5 h-3 w-3 shrink-0 animate-spin text-[#2ecc71]" />
            )}
            <span>
              <span className="text-slate-400">
                {run.index + 1}/{run.total} ·{" "}
              </span>
              <span className="font-semibold text-white">{run.current.label}</span>
              <span className="text-slate-400"> — {run.current.meaning}</span>
            </span>
          </div>
        ) : run.status === "done" ? (
          <span className="inline-flex items-start gap-1.5 font-medium text-[#86efac]">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {run.result}
          </span>
        ) : run.status === "error" ? (
          <span className="inline-flex items-start gap-1.5 font-medium text-amber-200">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Couldn&apos;t fill the form: {run.error}
          </span>
        ) : null}
      </div>
    </div>
  );
}
