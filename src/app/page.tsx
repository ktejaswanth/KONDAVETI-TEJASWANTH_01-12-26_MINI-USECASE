"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  Leaf,
  Recycle,
  Target,
  UtensilsCrossed,
  Box,
  Camera,
  Sparkles,
} from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { TopBar } from "@/components/layout/TopBar";
import { MetricCard } from "@/components/layout/MetricCard";
import {
  useOptionalRestaurant,
  RestaurantProvider,
} from "@/components/layout/RestaurantContext";
import { Kitchen2DFallback } from "@/components/kitchen/Kitchen2DFallback";
import type { KitchenLiveData } from "@/components/kitchen/KitchenScene";
import { AIBriefingCard } from "@/components/ai/AIBriefingCard";
import { RealisticKitchen } from "@/components/kitchen/RealisticKitchen";
import { ROBOT_TOUR_STEPS, stepText, tourClipId, type KitchenSpot } from "@/lib/tour-steps";
import { getNarrator, minReadMs } from "@/lib/voice/narrator";
import { consumeTourOnLogin, TOUR_UI } from "@/lib/i18n/languages";
import { useTourLive } from "@/lib/tour-live";
import { formatCurrency, formatNumber } from "@/lib/utils";

const KitchenScene = dynamic(
  () => import("@/components/kitchen/KitchenScene").then((m) => m.KitchenScene),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full flex-col items-center justify-center bg-[#080c0a] text-slate-300">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-[#2ecc71]/25 border-t-[#2ecc71]" />
        <p className="mt-3 text-xs text-slate-400">Loading 3D Restaurant Kitchen...</p>
      </div>
    ),
  }
);

class SceneErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

interface HomeMetricsState {
  loaded: boolean;
  totalMeals: string;
  mealsTrend: string | null;
  mealsDir: "up" | "down" | "neutral";
  wasteReduced: string;
  wasteTrend: string | null;
  wasteDir: "up" | "down" | "neutral";
  co2Saved: string;
  co2Trend: string | null;
  co2Dir: "up" | "down" | "neutral";
  forecastAccuracy: string;
  forecastTrend: string | null;
  forecastDir: "up" | "down" | "neutral";
}

const EMPTY_METRICS: HomeMetricsState = {
  loaded: false,
  totalMeals: "—",
  mealsTrend: null,
  mealsDir: "neutral",
  wasteReduced: "—",
  wasteTrend: null,
  wasteDir: "neutral",
  co2Saved: "—",
  co2Trend: null,
  co2Dir: "neutral",
  forecastAccuracy: "—",
  forecastTrend: null,
  forecastDir: "neutral",
};

function detectWebGLSupport(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl2") || canvas.getContext("webgl") || canvas.getContext("experimental-webgl"))
    );
  } catch {
    return false;
  }
}

function KitchenHomeInner() {
  const router = useRouter();
  const ctx = useOptionalRestaurant();
  const activeRestaurant = ctx?.activeRestaurant ?? null;
  const isAuthenticated = ctx?.isAuthenticated ?? false;
  const loadingCtx = ctx?.loading ?? false;
  const tourCompleted = ctx?.tourCompleted ?? true;
  const tourActive = ctx?.tourActive ?? false;
  const tourStepIndex = ctx?.tourStepIndex ?? 0;
  const startTour = ctx?.startTour;
  const openAiPanel = ctx?.openAiPanel;

  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [manual2DMode, setManual2DMode] = React.useState<boolean | null>(null);
  // "real" = photo-realistic kitchen with the animated robot guide (default); "3d" = interactive 3D scene
  const [viewMode, setViewMode] = React.useState<"real" | "3d">("real");
  const tourLive = useTourLive();
  // Station the user clicked: the robot walks there, explains it by voice, then opens the page
  const [explore, setExplore] = React.useState<{ spot: KitchenSpot; route: string; stepId: string } | null>(null);
  const [exploreSpeaking, setExploreSpeaking] = React.useState(false);
  const [exploreOpening, setExploreOpening] = React.useState(false);
  const exploreTimer = React.useRef<number | undefined>(undefined);
  const language = ctx?.language ?? "en";
  const [metrics, setMetrics] = React.useState<HomeMetricsState>(EMPTY_METRICS);
  const [liveData, setLiveData] = React.useState<KitchenLiveData | null>(null);
  const autoStartedRef = React.useRef(false);
  const justSignedInRef = React.useRef<boolean | null>(null);

  const reducedMotion = React.useSyncExternalStore(
    (onStoreChange) => {
      if (typeof window === "undefined") return () => {};
      const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      mq.addEventListener("change", onStoreChange);
      return () => mq.removeEventListener("change", onStoreChange);
    },
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false
  );

  const auto2DMode = React.useSyncExternalStore(
    (onStoreChange) => {
      if (typeof window === "undefined") return () => {};
      window.addEventListener("resize", onStoreChange);
      return () => window.removeEventListener("resize", onStoreChange);
    },
    () =>
      typeof window !== "undefined" &&
      (window.innerWidth < 768 || !detectWebGLSupport()),
    () => false
  );

  const use2DMode = manual2DMode ?? auto2DMode;

  // Auto-start the guided voice tour on the first visit and after each sign-in
  React.useEffect(() => {
    if (loadingCtx || !isAuthenticated || tourActive || autoStartedRef.current) return;
    // First visit ever, or the user just signed in: Tray gives the voice tour automatically
    if (justSignedInRef.current === null) justSignedInRef.current = consumeTourOnLogin();
    if (tourCompleted && !justSignedInRef.current) return;
    const timer = window.setTimeout(() => {
      autoStartedRef.current = true;
      startTour?.(0);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [loadingCtx, isAuthenticated, tourCompleted, tourActive, startTour]);

  // Load real kitchen metrics from existing backend endpoints
  React.useEffect(() => {
    if (!isAuthenticated || !activeRestaurant) {
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const [analyticsRes, sustRes, forecastRes] = await Promise.all([
          fetch(`/api/v1/waste/analytics?restaurantId=${activeRestaurant.id}&days=30`, {
            cache: "no-store",
          }),
          fetch(`/api/v1/sustainability?restaurantId=${activeRestaurant.id}`, {
            cache: "no-store",
          }),
          fetch(`/api/v1/forecasting?restaurantId=${activeRestaurant.id}`, {
            cache: "no-store",
          }),
        ]);

        const [analytics, sust, forecastData] = await Promise.all([
          analyticsRes.ok ? analyticsRes.json() : null,
          sustRes.ok ? sustRes.json() : null,
          forecastRes.ok ? forecastRes.json() : null,
        ]);

        if (cancelled) return;

        // 1. Total Meals & real 7d vs prior 7d trend
        const mealsServed = Number(analytics?.kpis?.mealsServed || 0);
        const demandSeries: Array<{ date: string; served: number }> =
          analytics?.charts?.actualDemand || [];
        let mealsTrend: string | null = "30d total";
        let mealsDir: "up" | "down" | "neutral" = "neutral";
        if (demandSeries.length >= 14) {
          const recent7 = demandSeries.slice(-7).reduce((s, d) => s + Number(d.served || 0), 0);
          const prev7 = demandSeries.slice(-14, -7).reduce((s, d) => s + Number(d.served || 0), 0);
          if (prev7 > 0) {
            const pct = Math.round(((recent7 - prev7) / prev7) * 100);
            mealsTrend = `${pct >= 0 ? "+" : ""}${pct}%`;
            mealsDir = pct > 0 ? "up" : pct < 0 ? "down" : "neutral";
          }
        }

        // 2. Food Waste Reduced vs monthly target
        const targetKg = Number(sust?.monthlyTargetKg || 0);
        const measuredWasteKg = Number(sust?.measuredWasteKg || 0);
        const foodSavedKg = Number(sust?.estimatedImpact?.foodSavedKg || 0);
        let wasteReduced = "0%";
        let wasteTrend: string | null = "No waste logs";
        let wasteDir: "up" | "down" | "neutral" = "neutral";
        if (targetKg > 0 && (measuredWasteKg > 0 || mealsServed > 0)) {
          const pctReduced = Math.max(0, Math.round((foodSavedKg / targetKg) * 100));
          wasteReduced = `${pctReduced}%`;
          wasteTrend = `${formatNumber(foodSavedKg, 1)} kg saved`;
          wasteDir = foodSavedKg > 0 ? "up" : "down";
        }

        // 3. CO2 Saved
        const co2Kg = Number(
          sust?.estimatedImpact?.estimatedCo2eAvoidedKg ??
            analytics?.kpis?.estimatedCo2eAvoidedKg ??
            0
        );
        const co2Saved = `${formatNumber(co2Kg, 1)} kg`;
        const co2Trend = co2Kg > 0 ? "vs target" : "0 kg avoided";
        const co2Dir: "up" | "down" | "neutral" = co2Kg > 0 ? "up" : "neutral";

        // 4. Forecast Accuracy from latest completed XGBoost forecast
        const completedForecast = (forecastData?.forecasts || []).find(
          (f: { status: string }) => f.status === "completed"
        );
        let forecastAccuracy = "—";
        let forecastTrend: string | null = "Run forecast";
        let forecastDir: "up" | "down" | "neutral" = "neutral";
        if (completedForecast) {
          const results: Array<{ confidence_score?: number }> =
            completedForecast.forecast_results || [];
          if (results.length > 0) {
            const avgConf =
              results.reduce((s, r) => s + Number(r.confidence_score || 0), 0) /
              results.length;
            forecastAccuracy = `${Math.round(avgConf * 100)}%`;
            const mae = completedForecast.model_metrics?.mae;
            forecastTrend =
              typeof mae === "number"
                ? `MAE ${mae.toFixed(1)}`
                : completedForecast.insufficient_data
                  ? "Low history"
                  : `${completedForecast.horizon_days}d model`;
            forecastDir = completedForecast.insufficient_data ? "down" : "up";
          }
        }

        setLiveData({
          wasteTrend: ((analytics?.charts?.wasteTrend as Array<{ wasteKg: number }>) || []).map(
            (d) => Number(d.wasteKg || 0)
          ),
          wasteKgLabel: `${formatNumber(Number(analytics?.kpis?.totalWasteKg || 0), 1)} kg`,
          wasteCostLabel: formatCurrency(
            Number(analytics?.kpis?.financialLoss || 0),
            analytics?.currency || activeRestaurant.currency || "USD"
          ),
          mealsLabel: formatNumber(mealsServed, 0),
          inventoryHealthPct:
            typeof analytics?.kpis?.inventoryHealthPct === "number"
              ? analytics.kpis.inventoryHealthPct
              : null,
          pendingDecisions: (analytics?.pendingRecommendations || []).length,
        });

        setMetrics({
          loaded: true,
          totalMeals: formatNumber(mealsServed, 0),
          mealsTrend,
          mealsDir,
          wasteReduced,
          wasteTrend,
          wasteDir,
          co2Saved,
          co2Trend,
          co2Dir,
          forecastAccuracy,
          forecastTrend,
          forecastDir,
        });
      } catch {
        if (!cancelled) setMetrics(EMPTY_METRICS);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, activeRestaurant]);

  const effectiveMetrics =
    isAuthenticated && activeRestaurant ? metrics : EMPTY_METRICS;

  const activeTourStep = tourActive
    ? ROBOT_TOUR_STEPS[tourStepIndex] || ROBOT_TOUR_STEPS[0]
    : null;

  const exploreStep = explore ? ROBOT_TOUR_STEPS.find((s) => s.id === explore.stepId) ?? null : null;
  const robotSpot =
    tourLive.spotOverride ?? (activeTourStep ? activeTourStep.spot : explore ? explore.spot : "station");
  const greeting = TOUR_UI[language].greeting;
  const bubbleText = activeTourStep
    ? stepText(activeTourStep, language, {
        fullName: ctx?.userProfile?.full_name,
        restaurantName: activeRestaurant?.name,
      }).title
    : exploreStep
      ? stepText(exploreStep, language, {
          fullName: ctx?.userProfile?.full_name,
          restaurantName: activeRestaurant?.name,
        }).title
      : greeting;

  // The AI briefing card can be closed; stays closed for this browser session
  const [briefingClosed, setBriefingClosedState] = React.useState(() => {
    try {
      return typeof window !== "undefined" && window.sessionStorage.getItem("traytrack_briefing_closed") === "1";
    } catch {
      return false;
    }
  });
  const setBriefingClosed = React.useCallback((closed: boolean) => {
    setBriefingClosedState(closed);
    try {
      window.sessionStorage.setItem("traytrack_briefing_closed", closed ? "1" : "0");
    } catch {
      // storage unavailable: just keep it for this page view
    }
  }, []);

  const handleNavigateRoute = React.useCallback(
    (route: string) => {
      router.push(route);
    },
    [router]
  );

  const stopExplore = React.useCallback(() => {
    window.clearTimeout(exploreTimer.current);
    getNarrator().stop();
    setExploreSpeaking(false);
    setExploreOpening(false);
    setExplore(null);
  }, []);

  const handleSpotClick = React.useCallback(
    (spot: KitchenSpot, route: string) => {
      const step = ROBOT_TOUR_STEPS.find((s) => s.route === route);
      if (!step) {
        router.push(route);
        return;
      }
      window.clearTimeout(exploreTimer.current);
      setExploreOpening(false);
      setExplore({ spot, route, stepId: step.id });
      const { speech } = stepText(step, language, {
        fullName: ctx?.userProfile?.full_name,
        restaurantName: activeRestaurant?.name,
      });
      const startedAt = Date.now();
      const openPage = () => {
        // Never jump away before the user had time to read the explanation
        const wait = Math.max(1200, minReadMs(speech) - (Date.now() - startedAt));
        exploreTimer.current = window.setTimeout(() => {
          setExploreOpening(true);
          exploreTimer.current = window.setTimeout(() => router.push(route), 900);
        }, wait);
      };
      // Start talking right away (inside the click, so the browser allows audio) while the robot walks over
      void getNarrator()
        .speak(speech, {
          clipId: tourClipId(step.id, language),
          language,
          onStart: () => setExploreSpeaking(true),
          onEnd: () => {
            setExploreSpeaking(false);
            openPage();
          },
        })
        .then((src) => {
          // Audio blocked or unavailable: give the user time to read, then open
          if (src === null) openPage();
        });
    },
    [router, language, ctx?.userProfile?.full_name, activeRestaurant?.name]
  );

  // Stop talking if the user leaves the page or a tour starts
  React.useEffect(() => () => {
    window.clearTimeout(exploreTimer.current);
    getNarrator().stop();
  }, []);
  React.useEffect(() => {
    if (!tourActive) return;
    window.clearTimeout(exploreTimer.current);
  }, [tourActive]);

  const handleOpenAssistant = React.useCallback(() => {
    openAiPanel?.("chat");
  }, [openAiPanel]);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#080c0a] text-slate-100">
      <Sidebar
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <main className="relative flex-1 min-w-0 h-full overflow-hidden">
        {/* 3D / 2D Interactive Kitchen Viewport (in the kitchen photo view the metric cards sit below it) */}
        <div
          className={`absolute inset-x-0 top-0 ${
            viewMode === "real" && !tourActive ? "bottom-[188px] lg:bottom-[104px]" : "bottom-0"
          }`}
        >
          {viewMode === "real" ? (
            <RealisticKitchen
              spot={robotSpot}
              bubbleText={bubbleText}
              speaking={tourLive.speaking || (!tourActive && exploreSpeaking)}
              tourActive={tourActive}
              highlightSpot={
                activeTourStep ? (activeTourStep.kind === "feature" ? activeTourStep.spot : null) : explore?.spot ?? null
              }
              bubbleActions={
                !tourActive && explore ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const route = explore.route;
                        stopExplore();
                        router.push(route);
                      }}
                      className="rounded-full bg-[#2ecc71] px-2.5 py-1 text-[11px] font-semibold text-[#051a0d] hover:bg-[#3ee082] cursor-pointer"
                    >
                      {exploreOpening ? TOUR_UI[language].openingIn : `${TOUR_UI[language].openPage} →`}
                    </button>
                    <button
                      type="button"
                      onClick={stopExplore}
                      className="rounded-full border border-white/20 px-2.5 py-1 text-[11px] text-slate-200 hover:text-white cursor-pointer"
                    >
                      {TOUR_UI[language].stay}
                    </button>
                  </>
                ) : null
              }
              onSpotClick={handleSpotClick}
              onOpenAssistant={handleOpenAssistant}
            />
          ) : use2DMode ? (
            <Kitchen2DFallback
              activeHighlightId={activeTourStep?.objectId || null}
              onNavigateRoute={handleNavigateRoute}
              onOpenAssistant={handleOpenAssistant}
            />
          ) : (
            <SceneErrorBoundary
              fallback={
                <Kitchen2DFallback
                  activeHighlightId={activeTourStep?.objectId || null}
                  onNavigateRoute={handleNavigateRoute}
                  onOpenAssistant={handleOpenAssistant}
                />
              }
            >
              <KitchenScene
                tourActive={tourActive}
                activeTourStep={activeTourStep}
                reducedMotion={reducedMotion}
                onNavigateRoute={handleNavigateRoute}
                onOpenAssistant={handleOpenAssistant}
                onWebGLError={() => setManual2DMode(true)}
                liveData={liveData}
              />
            </SceneErrorBoundary>
          )}
        </div>

        {/* Floating Top Glass Bar */}
        <div className="pointer-events-none absolute top-4 left-4 right-4 z-20">
          <div className="pointer-events-auto">
            <TopBar
              onOpenMobileMenu={() => setMobileMenuOpen(true)}
              actions={
                <div className="flex items-center gap-1.5">
                {isAuthenticated && !tourActive && (
                  <button
                    type="button"
                    onClick={() => {
                      stopExplore();
                      startTour?.(0);
                    }}
                    title="Tray walks you through every TrayTrack feature by voice"
                    className="inline-flex h-9 items-center gap-1 rounded-full bg-[#2ecc71] px-3 text-[11px] font-semibold text-[#051a0d] hover:bg-[#3ee082] cursor-pointer"
                  >
                    ▶ {TOUR_UI[language].autoPlay}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleNavigateRoute("/ai-vision")}
                  title="AI Food Waste Vision — take or upload a plate photo"
                  aria-label="AI Food Vision"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#2ecc71]/40 bg-[#0e1512]/80 px-3 text-[11px] font-medium text-[#86efac] backdrop-blur-md hover:text-white cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span className="hidden xl:inline">AI Food Vision</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode(viewMode === "real" ? "3d" : "real")}
                  title="Switch between the realistic kitchen and the interactive 3D kitchen"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#2ecc71]/40 bg-[#0e1512]/80 px-3 text-[11px] font-medium text-[#86efac] backdrop-blur-md hover:text-white cursor-pointer"
                >
                  <Box className="h-3.5 w-3.5" />
                  {viewMode === "real" ? "Interactive 3D" : "Realistic View"}
                </button>
                {viewMode === "3d" && (
                <button
                  type="button"
                  onClick={() => setManual2DMode(!use2DMode)}
                  title="Switch between 3D Kitchen and 2D Floorplan mode"
                  className="inline-flex h-9 items-center rounded-full border border-white/15 bg-[#0e1512]/80 px-3 text-[11px] font-medium text-slate-200 backdrop-blur-md hover:border-[#2ecc71]/40 hover:text-white cursor-pointer"
                >
                  {use2DMode ? "3D View" : "2D Fallback"}
                </button>
                )}
                </div>
              }
            />
          </div>
        </div>

        {/* Hero Overlay (Top-Left, compact so it never blocks kitchen objects) */}
        <div className={`pointer-events-none absolute top-20 left-5 sm:left-7 z-10 max-w-xs ${viewMode === "real" ? "sr-only" : ""}`}>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.85)]">
            Tray<span className="text-[#2ecc71]">Track</span>
          </h1>
          <p className="mt-0.5 text-sm sm:text-base font-medium text-slate-100 drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)]">
            Smarter Meals. <span className="text-[#2ecc71]">Less Waste.</span>
          </p>
        </div>

        {/* AI Daily Briefing — Gemini summary of today's real kitchen data, with voice */}
        {isAuthenticated && activeRestaurant && !tourActive && !explore && (
          <div className="pointer-events-none absolute top-20 right-4 z-20 hidden w-[340px] md:block">
            <div className="pointer-events-auto flex justify-end">
              {briefingClosed ? (
                <button
                  type="button"
                  onClick={() => setBriefingClosed(false)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#2ecc71]/40 bg-[#0e1512]/85 px-3 text-[11px] font-medium text-[#86efac] backdrop-blur-md hover:text-white cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  AI Daily Briefing
                </button>
              ) : (
                <AIBriefingCard variant="compact" className="w-full" onClose={() => setBriefingClosed(true)} />
              )}
            </div>
          </div>
        )}

        {/* Accessible keyboard navigation bar for screen-reader & keyboard users */}
        <nav
          aria-label="Kitchen Stations Quick Access"
          className="sr-only focus-within:not-sr-only focus-within:absolute focus-within:top-36 focus-within:left-6 focus-within:z-30 flex flex-wrap gap-1.5 rounded-2xl border border-[#2ecc71]/45 bg-[#09130e]/95 p-2 shadow-xl"
        >
          {[
            { label: "Refrigerator (Inventory)", route: "/inventory" },
            { label: "Ingredient Shelves", route: "/ingredients" },
            { label: "Prep Island (Planner)", route: "/preparation-planner" },
            { label: "Return Counter (Log Waste)", route: "/waste" },
            { label: "Waste Bins", route: "/waste?view=categories" },
            { label: "Analytics Screen", route: "/dashboard" },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => handleNavigateRoute(item.route)}
              className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs text-white focus:outline-none focus:ring-2 focus:ring-[#2ecc71]"
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={handleOpenAssistant}
            className="rounded-lg bg-[#2ecc71] px-2.5 py-1 text-xs font-semibold text-[#051a0d]"
          >
            Open AI Robot Station
          </button>
        </nav>

        {/* Bottom 4 Compact Dark Glass Metric Cards (hidden during tour dock overlap if needed, or above bottom) */}
        {!tourActive && (
          <section
            aria-label="Live Kitchen Metrics"
            className={`pointer-events-none absolute left-4 right-4 z-20 ${
              viewMode === "real" ? "bottom-3" : "bottom-4"
            }`}
          >
            <div className="pointer-events-auto mx-auto grid max-w-6xl grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-4">
              <MetricCard
                label="Total Meals"
                value={effectiveMetrics.totalMeals}
                trend={isAuthenticated ? effectiveMetrics.mealsTrend : "Sign in"}
                trendDirection={effectiveMetrics.mealsDir}
                icon={UtensilsCrossed}
                hint="30-day served meals from meal_records"
                onClick={() => handleNavigateRoute("/dashboard")}
              />
              <MetricCard
                label="Food Waste Reduced"
                value={effectiveMetrics.wasteReduced}
                trend={isAuthenticated ? effectiveMetrics.wasteTrend : "Sign in"}
                trendDirection={effectiveMetrics.wasteDir}
                icon={Recycle}
                hint="Measured waste reduction vs monthly target"
                onClick={() => handleNavigateRoute("/waste")}
              />
              <MetricCard
                label="CO₂ Saved"
                value={effectiveMetrics.co2Saved}
                trend={isAuthenticated ? effectiveMetrics.co2Trend : "Sign in"}
                trendDirection={effectiveMetrics.co2Dir}
                icon={Leaf}
                hint="Estimated CO₂e avoided vs baseline target"
                onClick={() => handleNavigateRoute("/sustainability")}
              />
              <MetricCard
                label="Forecast Accuracy"
                value={effectiveMetrics.forecastAccuracy}
                trend={isAuthenticated ? effectiveMetrics.forecastTrend : "Sign in"}
                trendDirection={effectiveMetrics.forecastDir}
                icon={Target}
                hint="Average XGBoost demand forecast confidence"
                onClick={() => handleNavigateRoute("/forecasting")}
              />
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

export default function HomePage() {
  const existing = useOptionalRestaurant();
  if (existing) {
    return <KitchenHomeInner />;
  }
  return (
    <RestaurantProvider>
      <KitchenHomeInner />
    </RestaurantProvider>
  );
}
