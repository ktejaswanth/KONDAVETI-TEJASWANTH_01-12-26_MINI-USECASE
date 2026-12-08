"use client";

import { Languages } from "lucide-react";
import { APP_LANGUAGES, type AppLanguage } from "@/lib/i18n/languages";
import { cn } from "@/lib/utils";

/** Telugu / English / Hindi selector for the AI guide's spoken language. */
export function LanguagePicker({
  value,
  onChange,
  label = "AI guide language",
  hint = "Tray, your AI assistant, will give you the tour in this language.",
  compact = false,
}: {
  value: AppLanguage;
  onChange: (lang: AppLanguage) => void;
  label?: string;
  hint?: string;
  compact?: boolean;
}) {
  return (
    <fieldset>
      <legend className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-300">
        <Languages className="h-3.5 w-3.5 text-[#2ecc71]" />
        {label}
      </legend>
      <div role="radiogroup" className="grid grid-cols-3 gap-2">
        {APP_LANGUAGES.map((l) => {
          const active = value === l.id;
          return (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(l.id)}
              className={cn(
                "rounded-xl border px-2 text-center transition-colors cursor-pointer",
                compact ? "py-1.5" : "py-2.5",
                active
                  ? "border-[#2ecc71]/70 bg-[#2ecc71]/15 text-white shadow-[0_0_16px_rgba(46,204,113,0.25)]"
                  : "border-white/12 bg-white/[0.03] text-slate-300 hover:border-[#2ecc71]/40"
              )}
            >
              <div className={cn("font-semibold", compact ? "text-xs" : "text-sm")}>{l.native}</div>
              {!compact && l.native !== l.label && (
                <div className="text-[10px] text-slate-400">{l.label}</div>
              )}
            </button>
          );
        })}
      </div>
      {hint && !compact && <p className="mt-1 text-[11px] text-slate-500">{hint}</p>}
    </fieldset>
  );
}
