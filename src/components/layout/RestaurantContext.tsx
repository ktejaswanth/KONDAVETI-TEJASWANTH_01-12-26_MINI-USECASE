"use client";

import * as React from "react";
import { useRestaurantRealtime } from "@/lib/hooks/useRestaurantRealtime";

export interface RestaurantSummary {
  id: string;
  name: string;
  currency: string;
  timezone: string;
  cuisine_type?: string | null;
  monthly_waste_target_kg?: number;
  memberRole: string;
}

interface RestaurantContextValue {
  restaurants: RestaurantSummary[];
  activeRestaurant: RestaurantSummary | null;
  setActiveRestaurantId: (id: string) => void;
  loading: boolean;
  error: string | null;
  unreadNotifications: number;
  refreshContext: () => Promise<void>;
}

const RestaurantContext = React.createContext<RestaurantContextValue | null>(null);

export function RestaurantProvider({ children }: { children: React.ReactNode }) {
  const [restaurants, setRestaurants] = React.useState<RestaurantSummary[]>([]);
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [unreadNotifications, setUnreadNotifications] = React.useState(0);

  const loadRestaurants = React.useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/v1/restaurants", { cache: "no-store" });
      if (res.status === 401) {
        setRestaurants([]);
        setLoading(false);
        return;
      }
      const data = await res.json();
      if (!res.ok) {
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
      if (!cancelled) await loadRestaurants();
    })();
    return () => {
      cancelled = true;
    };
  }, [loadRestaurants]);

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

  const activeRestaurant =
    restaurants.find((r) => r.id === activeId) || restaurants[0] || null;

  return (
    <RestaurantContext.Provider
      value={{
        restaurants,
        activeRestaurant,
        setActiveRestaurantId,
        loading,
        error,
        unreadNotifications,
        refreshContext: loadRestaurants,
      }}
    >
      {children}
    </RestaurantContext.Provider>
  );
}

export function useRestaurant() {
  const ctx = React.useContext(RestaurantContext);
  if (!ctx) {
    throw new Error("useRestaurant must be used inside RestaurantProvider");
  }
  return ctx;
}
