"use client";

import * as React from "react";
import type { KitchenSpot } from "@/lib/tour-steps";

/** Live state the guided tour shares with the kitchen scene (robot position, speaking). */
export interface TourLiveState {
  speaking: boolean;
  /** Overrides the step's spot (used for the overview "walk around" hops) */
  spotOverride: KitchenSpot | null;
}

let state: TourLiveState = { speaking: false, spotOverride: null };
const listeners = new Set<() => void>();

export function setTourLive(patch: Partial<TourLiveState>) {
  const next = { ...state, ...patch };
  if (next.speaking === state.speaking && next.spotOverride === state.spotOverride) return;
  state = next;
  listeners.forEach((l) => l());
}

export function useTourLive(): TourLiveState {
  return React.useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
    () => state
  );
}
