"use client";

import * as React from "react";
import { RestaurantProvider } from "@/components/layout/RestaurantContext";
import { AIAssistantPanel } from "@/components/ai/AIAssistantPanel";
import { RobotTour } from "@/components/kitchen/RobotTour";

export function ClientRootProvider({ children }: { children: React.ReactNode }) {
  return (
    <RestaurantProvider>
      {children}
      <AIAssistantPanel />
      <RobotTour />
    </RestaurantProvider>
  );
}
