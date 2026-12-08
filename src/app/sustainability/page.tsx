"use client";

import * as React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Camera, Info, Leaf } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { useRestaurant } from "@/components/layout/RestaurantContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState, LoadingState } from "@/components/ui/state-views";
import { formatDateShort, formatNumber } from "@/lib/utils";

interface SustainabilityHistoryRow {
  id: string;
  metric_month: string;
  total_waste_kg: number;
  food_saved_kg: number;
  estimated_co2e_avoided_kg: number;
}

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
  history: SustainabilityHistoryRow[];
}

function SustainabilityContent() {
  const { activeRestaurant } = useRestaurant();
  const [data, setData] = React.useState<SustainabilityResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    if (!activeRestaurant) return;
    setError(null);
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
    let cancelled = false;
    (async () => {
      if (!cancelled) await loadData();
    })();
    return () => {
      cancelled = true;
    };
  }, [loadData]);

  async function handleSaveSnapshot() {
    if (!activeRestaurant) return;
    setSaving(true);
    setNotice(null);
    const res = await fetch("/api/v1/sustainability", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restaurantId: activeRestaurant.id }),
    });
    setSaving(false);
    if (res.ok) {
      setNotice("Saved current month sustainability snapshot to database.");
      await loadData();
    }
  }

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-400">
          Reporting Month: <span className="font-semibold text-white">{data.currentMonth}</span>
        </div>
        <Button size="sm" onClick={handleSaveSnapshot} disabled={saving}>
          <Camera className="h-3.5 w-3.5" />
          {saving ? "Saving Snapshot..." : "Save Monthly Snapshot"}
        </Button>
      </div>

      {notice && (
        <div className="rounded-xl border border-[#2ecc71]/35 bg-[#2ecc71]/12 p-3 text-xs text-[#86efac]">
          {notice}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-400">Measured Waste (Month)</span>
              <Badge variant="outline">Directly Measured</Badge>
            </div>
            <div className="mt-2 text-2xl font-bold text-white tabular-nums">
              {formatNumber(data.measuredWasteKg, 1)} kg
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              Target ceiling: {data.monthlyTargetKg} kg
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-400">Food Saved vs Target</span>
              <Badge variant="success">Calculated</Badge>
            </div>
            <div className="mt-2 text-2xl font-bold text-[#2ecc71] tabular-nums">
              {formatNumber(data.estimatedImpact.foodSavedKg, 1)} kg
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              {data.estimatedImpact.wasteReductionPct}% below monthly target
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-400">Est. CO2e Avoided</span>
              <Badge variant="secondary">Estimated</Badge>
            </div>
            <div className="mt-2 text-2xl font-bold text-[#4ade80] tabular-nums">
              {formatNumber(data.estimatedImpact.estimatedCo2eAvoidedKg, 1)} kg CO2e
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              Factor: {data.conversionFactor.co2eKgPerKgWaste} kg CO2e / kg waste
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-400">Est. Water Saved</span>
              <Badge variant="secondary">Estimated</Badge>
            </div>
            <div className="mt-2 text-2xl font-bold text-sky-300 tabular-nums">
              {formatNumber(data.estimatedImpact.estimatedWaterSavedLiters, 0)} L
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              Standardized 1,000 L / kg factor
            </div>
          </CardContent>
        </Card>
      </div>

      {data.history.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Monthly Sustainability Snapshots</CardTitle>
            <CardDescription>Measured waste vs calculated food saved (kg)</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.history}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" vertical={false} />
                <XAxis dataKey="metric_month" tick={{ fontSize: 11, fill: "#94a3b8" }} />
                <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} />
                <Tooltip contentStyle={{ backgroundColor: "#0c1410", borderColor: "rgba(46,204,113,0.35)", color: "#f8fafc" }} />
                <Bar dataKey="total_waste_kg" name="Measured Waste (kg)" fill="#64748b" radius={[4, 4, 0, 0]} />
                <Bar dataKey="food_saved_kg" name="Food Saved (kg)" fill="#2ecc71" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Leaf className="h-4 w-4 text-[#2ecc71]" />
            Environmental Conversion Factor Disclosure
          </CardTitle>
          <CardDescription>
            TrayTrack separates directly measured kitchen waste from estimated environmental impacts
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-xs text-slate-300">
          <div className="flex items-start gap-2 rounded-xl border border-white/10 bg-white/[0.04] p-3">
            <Info className="h-4 w-4 text-[#2ecc71] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div>
                <span className="font-semibold text-white">Source:</span>{" "}
                {data.conversionFactor.source}
              </div>
              <div>
                <span className="font-semibold text-white">Configured factor:</span>{" "}
                {data.conversionFactor.co2eKgPerKgWaste} kg CO2e per kg food waste (updated{" "}
                {formatDateShort(data.conversionFactor.updatedAt)})
              </div>
              <p className="text-slate-400">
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
