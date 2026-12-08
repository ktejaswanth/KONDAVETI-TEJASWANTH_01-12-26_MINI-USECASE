"use client";

import { useEffect, useRef } from "react";
import { createClient, isSupabaseBrowserConfigured } from "@/lib/supabase/client";
import { DATA_CHANGED_EVENT } from "@/lib/tour-demo";

/** Reloads a view when the guided tour adds sample data. */
export function useDataChangedRefresh(onChange: () => void) {
  const ref = useRef(onChange);
  useEffect(() => {
    ref.current = onChange;
  });
  useEffect(() => {
    const handler = () => ref.current();
    window.addEventListener(DATA_CHANGED_EVENT, handler);
    return () => window.removeEventListener(DATA_CHANGED_EVENT, handler);
  }, []);
}

type RealtimeTable =
  | "waste_records"
  | "inventory"
  | "notifications"
  | "ai_analysis_jobs"
  | "ai_recommendations"
  | "preparation_plans";

/**
 * Restaurant-scoped Supabase Realtime subscription.
 * Only subscribes to the specific operational table(s) needed by the view.
 */
export function useRestaurantRealtime(
  restaurantId: string | null | undefined,
  tables: RealtimeTable[],
  onChange: () => void
) {
  useDataChangedRefresh(onChange);

  useEffect(() => {
    if (!restaurantId || tables.length === 0 || !isSupabaseBrowserConfigured()) {
      return;
    }

    const supabase = createClient();
    const channel = supabase.channel(`rt-${restaurantId}-${tables.join("-")}`);

    for (const table of tables) {
      channel.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table,
          filter: `restaurant_id=eq.${restaurantId}`,
        },
        () => {
          onChange();
        }
      );
    }

    channel.subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restaurantId, tables.join(",")]);
}
