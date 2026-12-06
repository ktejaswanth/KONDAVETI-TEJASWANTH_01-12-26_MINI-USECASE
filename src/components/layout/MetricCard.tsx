import * as React from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

export interface MetricCardProps {
  label: string;
  value: string;
  trend?: string | null;
  trendDirection?: "up" | "down" | "neutral";
  icon: React.ComponentType<{ className?: string }>;
  hint?: string;
  onClick?: () => void;
}

export function MetricCard({
  label,
  value,
  trend,
  trendDirection = "neutral",
  icon: Icon,
  hint,
  onClick,
}: MetricCardProps) {
  const TrendIcon =
    trendDirection === "up"
      ? ArrowUpRight
      : trendDirection === "down"
        ? ArrowDownRight
        : Minus;

  const trendColor =
    trendDirection === "up"
      ? "text-[#2ecc71]"
      : trendDirection === "down"
        ? "text-amber-400"
        : "text-slate-400";

  const Wrapper = onClick ? "button" : "div";

  return (
    <Wrapper
      type={onClick ? "button" : undefined}
      onClick={onClick}
      title={hint}
      className={cn(
        "flex items-center gap-3.5 rounded-2xl border border-white/12 bg-[#0c1410]/80 px-4 py-3 text-left backdrop-blur-xl shadow-[0_12px_30px_rgba(0,0,0,0.45)] transition-all",
        onClick && "hover:border-[#2ecc71]/45 hover:bg-[#122019]/90 cursor-pointer"
      )}
    >
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#2ecc71]/25 bg-[#2ecc71]/12 text-[#2ecc71]">
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-medium text-slate-400 truncate">{label}</div>
        <div className="mt-0.5 flex items-baseline gap-2">
          <span className="text-xl font-bold tracking-tight text-white tabular-nums">
            {value}
          </span>
          {trend && (
            <span
              className={cn(
                "inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums",
                trendColor
              )}
            >
              <TrendIcon className="h-3 w-3" />
              {trend}
            </span>
          )}
        </div>
      </div>
    </Wrapper>
  );
}
