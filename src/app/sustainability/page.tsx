"use client";

import * as React from "react";
import { Info, Leaf } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { useRestaurant } from "@/components/layout/RestaurantContext";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState, LoadingState } from "@/components/ui/state-views";
import { formatDateShort, formatNumber } from "@/lib/utils";

interface SustainabilityResponse {
  currentMonth: string;
  measuredWasteKg: number;
  monthlyTargetKg: number;
  conversionFactor: {
    co2eKgPerKgWaste: number;
    source: string;
    updatedAt: string;
  };
  estimatedImpact: {
    foodSavedKg: number;
    wasteReductionPct: number;
    estimatedCo2eAvoidedKg: number;
    estimatedWaterSavedLiters: number;
    isEstimatedEnvironmentalImpact: boolean;
  };
}

function SustainabilityContent() {
  const { activeRestaurant } = useRestaurant();
  const [data, setData] = React.useState<SustainabilityResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    if (!activeRestaurant) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/v1/sustainability?restaurantId=${activeRestaurant.id}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load sustainability metrics");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error loading sustainability");
    } finally {
      setLoading(false);
    }
  }, [activeRestaurant]);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500">Measured Waste (Month)</span>
              <Badge variant="outline">Directly Measured</Badge>
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
              {formatNumber(data.measuredWasteKg, 1)} kg
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Target ceiling: {data.monthlyTargetKg} kg
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500">Food Saved vs Target</span>
              <Badge variant="success">Calculated</Badge>
            </div>
            <div className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">
              {formatNumber(data.estimatedImpact.foodSavedKg, 1)} kg
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              {data.estimatedImpact.wasteReductionPct}% below monthly target
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500">Est. CO2e Avoided</span>
              <Badge variant="secondary">Estimated</Badge>
            </div>
            <div className="mt-2 text-2xl font-bold text-[#0f3d2e] tabular-nums">
              {formatNumber(data.estimatedImpact.estimatedCo2eAvoidedKg, 1)} kg CO2e
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Factor: {data.conversionFactor.co2eKgPerKgWaste} kg CO2e / kg waste
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500">Est. Water Saved</span>
              <Badge variant="secondary">Estimated</Badge>
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
              {formatNumber(data.estimatedImpact.estimatedWaterSavedLiters, 0)} L
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Standardized 1,000 L / kg factor
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Leaf className="h-4 w-4 text-emerald-600" />
            Environmental Conversion Factor Disclosure
          </CardTitle>
          <CardDescription>
            TrayTrack separates directly measured kitchen waste from estimated environmental impacts
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-xs text-slate-600">
          <div className="flex items-start gap-2 rounded-lg border border-[#e2e8e4] bg-[#f8faf9] p-3">
            <Info className="h-4 w-4 text-[#0f3d2e] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div>
                <span className="font-semibold text-slate-900">Source:</span>{" "}
                {data.conversionFactor.source}
              </div>
              <div>
                <span className="font-semibold text-slate-900">Configured factor:</span>{" "}
                {data.conversionFactor.co2eKgPerKgWaste} kg CO2e per kg food waste (updated{" "}
                {formatDateShort(data.conversionFactor.updatedAt)})
              </div>
              <p className="text-slate-500">
                You can customize your restaurant&apos;s monthly waste reduction target and CO2e conversion factor in Settings.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function SustainabilityPage() {
  return (
    <AppShell
      title="Sustainability Intelligence"
      subtitle="Track measured food waste reduction and estimated CO2e / resource savings"
    >
      <SustainabilityContent />
    </AppShell>
  );
}
