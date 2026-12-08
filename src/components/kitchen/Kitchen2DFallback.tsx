"use client";

import * as React from "react";
import {
  BarChart3,
  Bot,
  ChefHat,
  ClipboardCheck,
  Package,
  Refrigerator,
  Trash2,
  UtensilsCrossed,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface StationCard {
  id: string;
  label: string;
  sublabel: string;
  route: string;
  icon: React.ComponentType<{ className?: string }>;
}

const KITCHEN_STATIONS_2D: StationCard[] = [
  {
    id: "refrigerator",
    label: "Cold Storage Fridge",
    sublabel: "Inventory & Expiry Risk",
    route: "/inventory",
    icon: Refrigerator,
  },
  {
    id: "shelves",
    label: "Ingredient Shelves",
    sublabel: "Catalog & Safety Stock",
    route: "/ingredients",
    icon: Package,
  },
  {
    id: "prep_island",
    label: "Central Prep Island",
    sublabel: "Preparation Planner",
    route: "/preparation-planner",
    icon: ClipboardCheck,
  },
  {
    id: "return_counter",
    label: "Food-Return Counter",
    sublabel: "Log Returned Food",
    route: "/waste",
    icon: UtensilsCrossed,
  },
  {
    id: "waste_bins",
    label: "Sorted Waste Bins",
    sublabel: "Waste Categories & Ledger",
    route: "/waste?view=categories",
    icon: Trash2,
  },
  {
    id: "analytics_screen",
    label: "Analytics Screen",
    sublabel: "Kitchen Trends & Reports",
    route: "/dashboard",
    icon: BarChart3,
  },
];

export function Kitchen2DFallback({
  activeHighlightId,
  onNavigateRoute,
  onOpenAssistant,
}: {
  activeHighlightId?: string | null;
  onNavigateRoute: (route: string) => void;
  onOpenAssistant: () => void;
}) {
  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-y-auto px-4 py-24 lg:px-8">
      {/* Ambient emerald + amber floorplan backdrop */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 30% 30%, rgba(245,158,11,0.12), transparent 50%), radial-gradient(circle at 75% 65%, rgba(46,204,113,0.14), transparent 52%)",
        }}
      />

      <div className="relative z-10 grid w-full max-w-5xl gap-4 md:grid-cols-12">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 md:col-span-8">
          {KITCHEN_STATIONS_2D.map((station) => {
            const Icon = station.icon;
            const highlighted = activeHighlightId === station.id;
            return (
              <button
                key={station.id}
                type="button"
                onClick={() => onNavigateRoute(station.route)}
                className={cn(
                  "flex flex-col justify-between rounded-2xl border p-4 text-left backdrop-blur-xl transition-all cursor-pointer",
                  highlighted
                    ? "border-[#2ecc71] bg-[#10261b]/95 shadow-[0_0_24px_rgba(46,204,113,0.3)]"
                    : "border-white/12 bg-[#0c1410]/85 hover:border-[#2ecc71]/50 hover:bg-[#122019]/90"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#2ecc71]/30 bg-[#2ecc71]/15 text-[#2ecc71]">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="text-[11px] font-medium text-[#2ecc71]">Open →</span>
                </div>
                <div className="mt-4">
                  <div className="text-sm font-semibold text-white">{station.label}</div>
                  <div className="mt-0.5 text-xs text-slate-400">{station.sublabel}</div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Dedicated AI Robot Station Card */}
        <div className="md:col-span-4 flex flex-col justify-between rounded-2xl border border-[#2ecc71]/40 bg-gradient-to-b from-[#10251a]/90 to-[#0a130f]/95 p-5 backdrop-blur-xl shadow-[0_0_32px_rgba(46,204,113,0.18)]">
          <div className="space-y-3 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-[#2ecc71]/50 bg-[#2ecc71]/15 text-[#2ecc71] shadow-[0_0_24px_rgba(46,204,113,0.3)]">
              <ChefHat className="h-8 w-8" />
            </div>
            <div className="inline-block rounded-xl border border-[#2ecc71]/30 bg-black/40 px-3 py-1.5 text-xs text-slate-100">
              &ldquo;Hello Chef! How can I help you today?&rdquo;
            </div>
            <p className="text-xs text-slate-400">
              All 9 AI tools — Vision, Forecasting, Prep Optimization, Inventory & Expiry Risk,
              Anomalies, Decisions & Sustainability.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAssistant}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-[#2ecc71] px-4 py-2.5 text-sm font-semibold text-[#051a0d] shadow-[0_0_24px_rgba(46,204,113,0.35)] hover:bg-[#3ee082] cursor-pointer"
          >
            <Bot className="h-4 w-4" />
            AI Assistant ›
          </button>
        </div>
      </div>
    </div>
  );
}
