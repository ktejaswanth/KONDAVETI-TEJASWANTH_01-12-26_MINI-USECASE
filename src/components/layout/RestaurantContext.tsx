"use client";

import * as React from "react";
import { useRestaurantRealtime } from "@/lib/hooks/useRestaurantRealtime";
import { createClient, isSupabaseBrowserConfigured } from "@/lib/supabase/client";
import {
  DEFAULT_LANGUAGE,
  getStoredLanguage,
  isAppLanguage,
  storeLanguage,
  type AppLanguage,
  TOUR_ACTIVE_SESSION_KEY,
} from "@/lib/i18n/languages";

export interface RestaurantSummary {
  id: string;
  name: string;
  currency: string;
  timezone: string;
  cuisine_type?: string | null;
  monthly_waste_target_kg?: number;
  memberRole: string;
}

export interface UserProfileSummary {
  id: string;
  email: string;
  full_name: string;
  avatar_url?: string | null;
  tour_completed: boolean;
  preferred_language?: AppLanguage | null;
}

export interface HealthSummary {
  status: "healthy" | "degraded" | "checking";
  supabaseReachable: boolean;
  geminiReachable: boolean;
  mlServiceReachable: boolean;
}

export type AiFeatureTab =
  | "chat"
  | "vision"
  | "insights"
  | "forecasting"
  | "inventory"
  | "expiry"
  | "preparation"
  | "decisions"
  | "anomalies"
  | "sustainability";

interface RestaurantContextValue {
  restaurants: RestaurantSummary[];
  activeRestaurant: RestaurantSummary | null;
  setActiveRestaurantId: (id: string) => void;
  userProfile: UserProfileSummary | null;
  isAuthenticated: boolean;
  health: HealthSummary;
  loading: boolean;
  error: string | null;
  unreadNotifications: number;
  tourCompleted: boolean;
  tourActive: boolean;
  tourStepIndex: number;
  setTourActive: (active: boolean) => void;
  setTourStepIndex: React.Dispatch<React.SetStateAction<number>>;
  completeTour: () => Promise<void>;
  startTour: (startIndex?: number) => void;
  aiPanelOpen: boolean;
  aiPanelTab: AiFeatureTab;
  openAiPanel: (tab?: AiFeatureTab) => void;
  closeAiPanel: () => void;
  refreshContext: () => Promise<void>;
  /** Language the AI guide speaks (Telugu / English / Hindi) */
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => Promise<void>;
}

const TOUR_STORAGE_KEY = "traytrack_tour_completed_v1";

const RestaurantContext = React.createContext<RestaurantContextValue | null>(null);

export function RestaurantProvider({ children }: { children: React.ReactNode }) {
  const [restaurants, setRestaurants] = React.useState<RestaurantSummary[]>([]);
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [userProfile, setUserProfile] = React.useState<UserProfileSummary | null>(null);
  const [isAuthenticated, setIsAuthenticated] = React.useState(false);
  const [health, setHealth] = React.useState<HealthSummary>({
    status: "checking",
    supabaseReachable: false,
    geminiReachable: false,
    mlServiceReachable: false,
  });
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [unreadNotifications, setUnreadNotifications] = React.useState(0);

  const [tourCompleted, setTourCompleted] = React.useState(true);
  const [tourActive, setTourActive] = React.useState(false);
  const [tourStepIndex, setTourStepIndex] = React.useState(0);

  const [aiPanelOpen, setAiPanelOpen] = React.useState(false);
  const [aiPanelTab, setAiPanelTab] = React.useState<AiFeatureTab>("chat");
  const [language, setLanguageState] = React.useState<AppLanguage>(DEFAULT_LANGUAGE);

  const loadHealth = React.useCallback(async () => {
    try {
      const res = await fetch("/api/v1/health", { cache: "no-store" });
      if (!res.ok) throw new Error("Health check failed");
      const json = await res.json();
      setHealth({
        status: json.status === "healthy" ? "healthy" : "degraded",
        supabaseReachable: Boolean(json.integrations?.supabaseReachable),
        geminiReachable: Boolean(json.integrations?.geminiReachable),
        mlServiceReachable: Boolean(json.integrations?.mlServiceReachable),
      });
    } catch {
      setHealth({
        status: "degraded",
        supabaseReachable: false,
        geminiReachable: false,
        mlServiceReachable: false,
      });
    }
  }, []);

  const loadRestaurantsAndProfile = React.useCallback(async () => {
    setError(null);
    try {
      const [restRes, profRes] = await Promise.all([
        fetch("/api/v1/restaurants", { cache: "no-store" }),
        fetch("/api/v1/profile", { cache: "no-store" }),
      ]);

      if (restRes.status === 401 || profRes.status === 401) {
        setRestaurants([]);
        setUserProfile(null);
        setIsAuthenticated(false);
        if (typeof window !== "undefined") {
          const localDone = window.localStorage.getItem(TOUR_STORAGE_KEY) === "true";
          setTourCompleted(localDone);
        }
        setLoading(false);
        return;
      }

      setIsAuthenticated(true);

      if (profRes.ok) {
        const profJson = await profRes.json();
        const p = profJson.profile;
        if (p) {
          setUserProfile({
            id: p.id,
            email: p.email || "",
            full_name: p.full_name || "",
            avatar_url: p.avatar_url || null,
            tour_completed: Boolean(p.tour_completed),
            preferred_language: isAppLanguage(p.preferred_language) ? p.preferred_language : null,
          });
          // Account language wins; fall back to what was picked on this device (e.g. at login)
          const lang = isAppLanguage(p.preferred_language)
            ? p.preferred_language
            : getStoredLanguage() ?? DEFAULT_LANGUAGE;
          setLanguageState(lang);
          storeLanguage(lang);
          const localDone =
            typeof window !== "undefined" &&
            window.localStorage.getItem(TOUR_STORAGE_KEY) === "true";
          setTourCompleted(Boolean(p.tour_completed) || localDone);
        }
      }

      const data = await restRes.json();
      if (!restRes.ok) {
        throw new Error(data.error || "Failed to load restaurants");
      }
      const list: RestaurantSummary[] = data.restaurants || [];
      setRestaurants(list);

      const saved =
        typeof window !== "undefined"
          ? window.localStorage.getItem("traytrack_active_restaurant")
          : null;
      const validSaved = list.find((r) => r.id === saved);
      const chosen = validSaved || list[0] || null;
      setActiveId(chosen ? chosen.id : null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load restaurants");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadUnreadCount = React.useCallback(async (restId: string | null) => {
    if (!restId) {
      setUnreadNotifications(0);
      return;
    }
    try {
      const res = await fetch(`/api/v1/notifications?restaurantId=${restId}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      const unread = (data.notifications || []).filter(
        (n: { is_read: boolean }) => !n.is_read
      ).length;
      setUnreadNotifications(unread);
    } catch {
      // Non-blocking
    }
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!cancelled) {
        await Promise.all([loadRestaurantsAndProfile(), loadHealth()]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadRestaurantsAndProfile, loadHealth]);

  // Keep the signed-in state in sync with Supabase (sign-in / sign-out in this or another tab)
  const loadedUserIdRef = React.useRef<string | null | undefined>(undefined);
  React.useEffect(() => {
    loadedUserIdRef.current = isAuthenticated ? userProfile?.id ?? loadedUserIdRef.current : null;
  }, [isAuthenticated, userProfile?.id]);
  React.useEffect(() => {
    if (!isSupabaseBrowserConfigured()) return;
    const supabase = createClient();
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const userId = session?.user?.id ?? null;
      if (event === "SIGNED_OUT" && loadedUserIdRef.current) {
        void loadRestaurantsAndProfile();
      } else if (event === "SIGNED_IN" && userId && userId !== loadedUserIdRef.current) {
        void loadRestaurantsAndProfile();
      }
    });
    return () => data.subscription.unsubscribe();
  }, [loadRestaurantsAndProfile]);

  // Restore active tour across route navigation (e.g., when tour opens /inventory then returns to /)
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const raw = window.sessionStorage.getItem(TOUR_ACTIVE_SESSION_KEY);
    if (raw !== null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed >= 0) {
        Promise.resolve().then(() => {
          setTourStepIndex(parsed);
          setTourActive(true);
        });
      }
    }
  }, []);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    if (tourActive) {
      window.sessionStorage.setItem(TOUR_ACTIVE_SESSION_KEY, String(tourStepIndex));
    } else {
      window.sessionStorage.removeItem(TOUR_ACTIVE_SESSION_KEY);
    }
  }, [tourActive, tourStepIndex]);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!cancelled) await loadUnreadCount(activeId);
    })();
    return () => {
      cancelled = true;
    };
  }, [activeId, loadUnreadCount]);

  useRestaurantRealtime(activeId, ["notifications"], () => {
    loadUnreadCount(activeId);
  });

  const setActiveRestaurantId = React.useCallback((id: string) => {
    setActiveId(id);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("traytrack_active_restaurant", id);
    }
  }, []);

  const completeTour = React.useCallback(async () => {
    setTourActive(false);
    setTourCompleted(true);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(TOUR_STORAGE_KEY, "true");
      window.sessionStorage.removeItem(TOUR_ACTIVE_SESSION_KEY);
    }
    try {
      if (isAuthenticated) {
        await fetch("/api/v1/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tour_completed: true }),
        });
      }
    } catch {
      // localStorage fallback already persisted
    }
  }, [isAuthenticated]);

  const setLanguage = React.useCallback(
    async (lang: AppLanguage) => {
      setLanguageState(lang);
      storeLanguage(lang);
      if (!isAuthenticated) return;
      try {
        await fetch("/api/v1/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ preferred_language: lang }),
        });
      } catch {
        // kept locally; will retry next change
      }
    },
    [isAuthenticated]
  );

  const startTour = React.useCallback((startIndex = 0) => {
    setAiPanelOpen(false);
    setTourStepIndex(startIndex);
    setTourActive(true);
  }, []);

  const openAiPanel = React.useCallback((tab: AiFeatureTab = "chat") => {
    setAiPanelTab(tab);
    setAiPanelOpen(true);
  }, []);

  const closeAiPanel = React.useCallback(() => {
    setAiPanelOpen(false);
  }, []);

  const activeRestaurant =
    restaurants.find((r) => r.id === activeId) || restaurants[0] || null;

  return (
    <RestaurantContext.Provider
      value={{
        restaurants,
        activeRestaurant,
        setActiveRestaurantId,
        userProfile,
        isAuthenticated,
        health,
        loading,
        error,
        unreadNotifications,
        tourCompleted,
        tourActive,
        tourStepIndex,
        setTourActive,
        setTourStepIndex,
        completeTour,
        startTour,
        aiPanelOpen,
        aiPanelTab,
        openAiPanel,
        closeAiPanel,
        refreshContext: loadRestaurantsAndProfile,
        language,
        setLanguage,
      }}
    >
      {children}
    </RestaurantContext.Provider>
  );
}

export function useOptionalRestaurant() {
  return React.useContext(RestaurantContext);
}

export function useRestaurant() {
  const ctx = React.useContext(RestaurantContext);
  if (!ctx) {
    throw new Error("useRestaurant must be used inside RestaurantProvider");
  }
  return ctx;
}
