"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bell,
  ChevronDown,
  HelpCircle,
  LogIn,
  LogOut,
  Menu,
  PlayCircle,
  Settings,
  User,
} from "lucide-react";
import { resetTourSession } from "@/lib/i18n/languages";
import { createClient, isSupabaseBrowserConfigured } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { useRestaurant } from "./RestaurantContext";

export function TopBar({
  onOpenMobileMenu,
  showBackToKitchen = false,
  actions,
}: {
  onOpenMobileMenu?: () => void;
  showBackToKitchen?: boolean;
  actions?: React.ReactNode;
}) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const {
    restaurants,
    activeRestaurant,
    setActiveRestaurantId,
    userProfile,
    isAuthenticated,
    health,
    unreadNotifications,
    startTour,
  } = useRestaurant();

  const [menuOpen, setMenuOpen] = React.useState(false);
  const dropdownRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  async function handleSignOut() {
    setMenuOpen(false);
    if (isSupabaseBrowserConfigured()) {
      const supabase = createClient();
      await supabase.auth.signOut();
    }
    resetTourSession();
    // Full reload so no signed-in state (profile, restaurant, tour) survives in memory
    window.location.replace("/login");
  }

  function handleReplayTour() {
    setMenuOpen(false);
    if (pathname !== "/") {
      startTour(0);
      router.push("/");
    } else {
      startTour(0);
    }
  }

  const displayName =
    userProfile?.full_name?.trim() ||
    userProfile?.email?.split("@")[0] ||
    (isAuthenticated ? "Chef" : "Guest");
  const avatarInitial = displayName.charAt(0).toUpperCase() || "C";

  const statusLabel =
    health.status === "healthy"
      ? "Kitchen Online"
      : health.status === "checking"
        ? "Checking..."
        : "API Degraded";

  const statusDotClass =
    health.status === "healthy"
      ? "bg-[#2ecc71] shadow-[0_0_8px_#2ecc71]"
      : health.status === "checking"
        ? "bg-amber-400 animate-pulse"
        : "bg-amber-400";

  return (
    <header className="flex flex-wrap items-center justify-between gap-2.5">
      {/* Left group: mobile hamburger, optional Back to Kitchen, Restaurant selector */}
      <div className="flex items-center gap-2.5 flex-wrap">
        {onOpenMobileMenu && (
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="lg:hidden flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-[#0e1512]/80 text-slate-200 backdrop-blur-md hover:border-[#2ecc71]/40"
          >
            <Menu className="h-4 w-4" />
          </button>
        )}

        {showBackToKitchen && (
          <Link
            href="/"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#2ecc71]/35 bg-[#102319]/85 px-3.5 text-xs font-medium text-[#86efac] backdrop-blur-md transition-all hover:bg-[#163425] hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Kitchen
          </Link>
        )}

        <div className="relative flex h-9 items-center rounded-full border border-white/15 bg-[#0e1512]/80 px-3.5 backdrop-blur-md">
          {restaurants.length > 0 ? (
            <>
              <select
                aria-label="Select active restaurant"
                value={activeRestaurant?.id || ""}
                onChange={(e) => setActiveRestaurantId(e.target.value)}
                className="appearance-none bg-transparent pr-6 text-xs font-medium text-white focus:outline-none cursor-pointer [color-scheme:dark]"
              >
                {restaurants.map((r) => (
                  <option key={r.id} value={r.id} className="bg-[#0e1512] text-white">
                    {r.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 h-3.5 w-3.5 text-slate-400" />
            </>
          ) : (
            <Link
              href={isAuthenticated ? "/settings" : "/login"}
              className="text-xs font-medium text-slate-300 hover:text-white"
            >
              {isAuthenticated ? "Create Restaurant Workspace" : "Sign in to select kitchen"}
            </Link>
          )}
        </div>
      </div>

      {/* Right group: custom actions + Kitchen Online pill + Notification bell + User dropdown */}
      <div className="flex items-center gap-2.5 flex-wrap">
        {actions}

        <div
          title={
            health.status === "healthy"
              ? "Supabase & API services reachable"
              : "Backend integration degraded or unconfigured"
          }
          className="inline-flex h-9 items-center gap-2 rounded-full border border-white/15 bg-[#0e1512]/80 px-3.5 text-xs font-medium text-slate-100 backdrop-blur-md"
        >
          <span className={cn("h-2 w-2 rounded-full", statusDotClass)} />
          <span>{statusLabel}</span>
        </div>

        <Link
          href="/notifications"
          aria-label={`Notifications${unreadNotifications > 0 ? ` (${unreadNotifications} unread)` : ""}`}
          className="relative flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-[#0e1512]/80 text-slate-200 backdrop-blur-md transition-colors hover:border-[#2ecc71]/40 hover:text-white"
        >
          <Bell className="h-4 w-4" />
          {unreadNotifications > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white shadow-sm">
              {unreadNotifications > 99 ? "99+" : unreadNotifications}
            </span>
          )}
        </Link>

        {/* User dropdown */}
        <div ref={dropdownRef} className="relative">
          {isAuthenticated ? (
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              className="flex h-9 items-center gap-2 rounded-full border border-white/15 bg-[#0e1512]/80 pl-1.5 pr-3 text-xs font-medium text-white backdrop-blur-md transition-colors hover:border-[#2ecc71]/40 cursor-pointer"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/15 text-[11px] font-bold text-white">
                {avatarInitial}
              </span>
              <span className="max-w-[110px] truncate">{displayName}</span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>
          ) : (
            <Link
              href="/login"
              className="flex h-9 items-center gap-1.5 rounded-full border border-[#2ecc71]/40 bg-[#2ecc71]/15 px-3.5 text-xs font-semibold text-[#86efac] backdrop-blur-md transition-colors hover:bg-[#2ecc71]/25 hover:text-white"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign in
            </Link>
          )}

          {menuOpen && isAuthenticated && (
            <div
              role="menu"
              className="absolute right-0 mt-2 w-52 rounded-2xl border border-white/15 bg-[#0c1410]/95 p-1.5 shadow-2xl backdrop-blur-xl z-50"
            >
              <div className="px-3 py-2 border-b border-white/10">
                <div className="text-xs font-semibold text-white truncate">{displayName}</div>
                <div className="text-[11px] text-slate-400 truncate">{userProfile?.email}</div>
              </div>
              <Link
                href="/profile"
                onClick={() => setMenuOpen(false)}
                className="mt-1 flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-slate-200 hover:bg-white/[0.07]"
              >
                <User className="h-3.5 w-3.5 text-slate-400" />
                User Profile
              </Link>
              <Link
                href="/settings"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-slate-200 hover:bg-white/[0.07]"
              >
                <Settings className="h-3.5 w-3.5 text-slate-400" />
                Settings & Team
              </Link>
              <Link
                href="/help"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-slate-200 hover:bg-white/[0.07]"
              >
                <HelpCircle className="h-3.5 w-3.5 text-slate-400" />
                Help & Docs
              </Link>
              <button
                type="button"
                onClick={handleReplayTour}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs text-[#86efac] hover:bg-[#2ecc71]/15 cursor-pointer"
              >
                <PlayCircle className="h-3.5 w-3.5" />
                Replay Kitchen Tour
              </button>
              <div className="my-1 border-t border-white/10" />
              <button
                type="button"
                onClick={handleSignOut}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs text-red-300 hover:bg-red-500/15 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
