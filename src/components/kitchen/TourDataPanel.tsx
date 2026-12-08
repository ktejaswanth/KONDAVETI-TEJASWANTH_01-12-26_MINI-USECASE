"use client";

import * as React from "react";
import { AlertTriangle, BrainCircuit, CheckCircle2, Database, Loader2 } from "lucide-react";
import type { DemoField, DemoModel } from "@/lib/tour-demo";
import { cn } from "@/lib/utils";

export interface DemoRunState {
  key: string;
  status: "planning" | "typing" | "saving" | "done" | "error";
  fields: DemoField[];
  /** Fields fully typed so far */
  typedFields: number;
  /** Characters typed in the current field */
  typedChars: number;
  result?: string;
  error?: string;
}

/** Shows Tray typing synthetic data into each part of the record, what each part means, and the model used. */
export function TourDataPanel({
  heading,
  model,
  run,
}: {
  heading: string;
  model?: DemoModel;
  run: DemoRunState | null;
}) {
  const listRef = React.useRef<HTMLDivElement>(null);
  const current = run?.typedFields ?? 0;

  React.useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-row="${current}"]`);
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [current]);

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

      {model && (
        <div className="mt-2 rounded-lg border border-sky-400/25 bg-sky-500/[0.07] p-2 text-[10.5px] leading-snug text-slate-300">
          <div className="flex items-center gap-1 font-semibold text-sky-200">
            <BrainCircuit className="h-3.5 w-3.5" /> Model: {model.name}
          </div>
          <div className="mt-0.5">
            <span className="text-slate-400">How: </span>
            {model.how}
          </div>
          <div>
            <span className="text-slate-400">Why: </span>
            {model.why}
          </div>
        </div>
      )}

      <div ref={listRef} className="mt-2 max-h-36 space-y-1 overflow-y-auto pr-1">
        {!run || run.status === "planning" ? (
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Loader2 className="h-3 w-3 animate-spin" /> Preparing sample data…
          </div>
        ) : (
          run.fields.map((field, i) => {
            const done = i < run.typedFields || run.status === "saving" || run.status === "done" || run.status === "error";
            const active = !done && i === run.typedFields;
            const shown = done ? field.value : active ? field.value.slice(0, run.typedChars) : "";
            return (
              <div
                key={field.label}
                data-row={i}
                className={cn(
                  "grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)] gap-x-2 rounded-md px-1.5 py-1 transition-colors",
                  active ? "bg-[#2ecc71]/12" : "bg-white/[0.02]",
                  !done && !active && "opacity-45"
                )}
              >
                <div className="text-[10.5px] font-medium text-slate-300">{field.label}</div>
                <div className="min-h-[15px] font-mono text-[10.5px] text-white">
                  {shown}
                  {active && <span className="ml-px inline-block h-3 w-[5px] animate-pulse bg-[#2ecc71] align-middle" />}
                </div>
                <div className="col-span-2 text-[10px] leading-snug text-slate-400">{field.meaning}</div>
              </div>
            );
          })
        )}
      </div>

      {run && (run.status === "saving" || run.status === "done" || run.status === "error") && (
        <div
          className={cn(
            "mt-2 flex items-start gap-1.5 text-[11px] font-medium",
            run.status === "error" ? "text-amber-200" : "text-[#86efac]"
          )}
          aria-live="polite"
        >
          {run.status === "saving" ? (
            <>
              <Loader2 className="mt-0.5 h-3 w-3 shrink-0 animate-spin" /> Adding it to TrayTrack…
            </>
          ) : run.status === "done" ? (
            <>
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {run.result || "Done — these are the parts of the data"}
            </>
          ) : (
            <>
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Couldn&apos;t add the sample: {run.error}
            </>
          )}
        </div>
      )}
    </div>
  );
}
