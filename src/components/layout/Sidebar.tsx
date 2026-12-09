"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Boxes,
  FileText,
  Home,
  Leaf,
  Settings,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/ui/brand-logo";
import { cn } from "@/lib/utils";

const SIDEBAR_ITEMS = [
  { label: "Home", href: "/", icon: Home, match: (p: string) => p === "/" },
  {
    label: "Analytics",
    href: "/dashboard",
    icon: BarChart3,
    match: (p: string) =>
      p.startsWith("/dashboard") ||
      p.startsWith("/forecasting") ||
      p.startsWith("/sustainability") ||
      p.startsWith("/ai-insights") ||
      p.startsWith("/menu"),
  },
  {
    label: "Inventory",
    href: "/inventory",
    icon: Boxes,
    match: (p: string) =>
      p.startsWith("/inventory") ||
      p.startsWith("/ingredients") ||
      p.startsWith("/preparation-planner"),
  },
  {
    label: "Reports",
    href: "/reports",
    icon: FileText,
    match: (p: string) => p.startsWith("/reports") || p.startsWith("/waste"),
  },
  {
    label: "Settings",
    href: "/settings",
    icon: Settings,
    match: (p: string) =>
      p.startsWith("/settings") ||
      p.startsWith("/profile") ||
      p.startsWith("/help") ||
      p.startsWith("/notifications"),
  },
];

export function Sidebar({
  mobileOpen = false,
  onCloseMobile,
}: {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}) {
  const pathname = usePathname() || "/";

  const navBody = (
    <div
      className="flex h-full w-[184px] flex-col justify-between border-r border-white/10 px-3 py-5 text-slate-200 select-none"
      style={{
        background:
          "linear-gradient(180deg, #0b1b13 0%, #08130e 52%, #07100c 100%)",
      }}
    >
      <div className="space-y-6">
        {/* Brand header */}
        <Link
          href="/"
          onClick={onCloseMobile}
          className="flex flex-col items-center gap-1.5 px-2 pt-1 text-center group"
        >
          <BrandLogo className="h-9 w-9 transition-transform duration-200 group-hover:scale-105" />
          <div className="text-[15px] font-bold tracking-tight text-white">
            Tray<span className="text-[#2ecc71]">Track</span>
          </div>
        </Link>

        {/* Primary nav */}
        <nav aria-label="Primary Kitchen Navigation" className="space-y-1.5">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onCloseMobile}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-full px-3.5 py-2.5 text-[13px] font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2ecc71]",
                  active
                    ? "bg-gradient-to-r from-[#2ecc71]/35 via-[#2ecc71]/25 to-[#16a34a]/20 text-white border border-[#2ecc71]/45 shadow-[0_0_20px_rgba(46,204,113,0.22)]"
                    : "text-slate-300 hover:bg-white/[0.06] hover:text-white border border-transparent"
                )}
              >
                <span
                  className={cn(
                    "flex h-6 w-6 items-center justify-center rounded-full shrink-0 transition-colors",
                    active ? "bg-[#2ecc71] text-[#051a0d]" : "text-slate-400"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Bottom Eco Footer */}
      <div className="relative overflow-hidden rounded-2xl border border-[#2ecc71]/15 bg-[#0f2419]/60 px-3 py-3.5 text-left">
        <div className="mb-2 flex h-7 w-7 items-center justify-center rounded-full bg-[#2ecc71]/15 text-[#2ecc71]">
          <Leaf className="h-4 w-4" />
        </div>
        <div className="text-[11px] font-medium leading-snug text-slate-200">
          Smarter Meals.
          <br />
          <span className="text-[#2ecc71] font-semibold">Less Waste.</span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:w-[184px] lg:shrink-0 lg:sticky lg:top-0 lg:h-screen z-30">
        {navBody}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="absolute right-2 top-3 z-20 rounded-full bg-white/10 p-1.5 text-slate-200 hover:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>
            {navBody}
          </div>
        </div>
      )}
    </>
  );
}
