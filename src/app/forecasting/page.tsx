"use client";

import * as React from "react";
import { useDataChangedRefresh } from "@/lib/hooks/useRestaurantRealtime";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertCircle, Loader2, Sparkles, TrendingUp } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { useRestaurant } from "@/components/layout/RestaurantContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-views";

interface ForecastResultRow {
  id: string;
  forecast_date: string;
  predicted_servings: number;
  lower_bound_servings: number | null;
  upper_bound_servings: number | null;
  confidence_score: number | null;
  menu_items?: { id: string; name: string };
}

interface ForecastRecord {
  id: string;
  horizon_days: number;
  model_name: string;
  model_metrics: Record<string, unknown>;
  insufficient_data: boolean;
  data_points_used: number;
  ai_summary: string | null;
  created_at: string;
  forecast_results: ForecastResultRow[];
}

interface InventoryUsageRow {
  id: string;
  ingredient: { name: string; unit: string };
  prediction: {
    expectedUsage: number;
    availableStock: number;
    suggestedReplenishment: number;
    status: string;
  };
}

function ForecastingContent() {
  const { activeRestaurant } = useRestaurant();
  const [horizonDays, setHorizonDays] = React.useState<7 | 14 | 30>(7);
  const [forecasts, setForecasts] = React.useState<ForecastRecord[]>([]);
  const [historicalMeals, setHistoricalMeals] = React.useState<
    Array<{ service_date: string; quantity_sold: number }>
  >([]);
  const [ingredientReqs, setIngredientReqs] = React.useState<InventoryUsageRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [generating, setGenerating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    if (!activeRestaurant) return;
    setError(null);
    try {
      const [fRes, iRes] = await Promise.all([
        fetch(`/api/v1/forecasting?restaurantId=${activeRestaurant.id}`, {
          cache: "no-store",
        }),
        fetch(`/api/v1/inventory?restaurantId=${activeRestaurant.id}`, {
          cache: "no-store",
        }),
      ]);
      const [json, invJson] = await Promise.all([fRes.json(), iRes.json()]);
      if (!fRes.ok) throw new Error(json.error || "Failed to load forecasts");
      setForecasts(json.forecasts || []);
      setHistoricalMeals(json.historicalMeals || []);
      setIngredientReqs(invJson.inventory || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error loading forecasts");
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

  useDataChangedRefresh(loadData);

  async function handleGenerate() {
    if (!activeRestaurant) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/forecasting/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurantId: activeRestaurant.id,
          horizonDays,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to run XGBoost forecast");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Forecast generation failed");
    } finally {
      setGenerating(false);
    }
  }

  const latest = forecasts[0] || null;

  const histByDate: Record<string, number> = {};
  for (const m of historicalMeals) {
    histByDate[m.service_date] = (histByDate[m.service_date] || 0) + Number(m.quantity_sold || 0);
  }
  const historicalSeries = Object.entries(histByDate)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-14)
    .map(([date, actual]) => ({ date, actual, predicted: null as number | null }));

  const predByDate: Record<string, { predicted: number; lower: number; upper: number }> = {};
  for (const r of latest?.forecast_results || []) {
    if (!predByDate[r.forecast_date]) {
      predByDate[r.forecast_date] = { predicted: 0, lower: 0, upper: 0 };
    }
    predByDate[r.forecast_date].predicted += Number(r.predicted_servings || 0);
    predByDate[r.forecast_date].lower += Number(r.lower_bound_servings || 0);
    predByDate[r.forecast_date].upper += Number(r.upper_bound_servings || 0);
  }

  const predictedSeries = Object.entries(predByDate)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, v]) => ({
      date,
      actual: null as number | null,
      predicted: Math.round(v.predicted),
      lower: Math.round(v.lower),
      upper: Math.round(v.upper),
    }));

  const combinedChart = [...historicalSeries, ...predictedSeries];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Select
            data-tour="forecast.horizon"
            value={String(horizonDays)}
            onChange={(e) => setHorizonDays(Number(e.target.value) as 7 | 14 | 30)}
            className="w-40"
          >
            <option value="7">Next 7 days</option>
            <option value="14">Next 14 days</option>
            <option value="30">Next 30 days</option>
          </Select>
          <Button onClick={handleGenerate} disabled={generating} data-tour="forecast.submit">
            {generating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Training XGBoost...
              </>
            ) : (
              <>
                <TrendingUp className="h-4 w-4" />
                Recalculate Forecast
              </>
            )}
          </Button>
        </div>
        {latest && (
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Badge variant="outline">{latest.model_name}</Badge>
            <span>Training points: {latest.data_points_used}</span>
          </div>
        )}
      </div>

      {error && <ErrorState message={error} onRetry={loadData} />}

      {loading ? (
        <LoadingState />
      ) : !latest ? (
        <EmptyState
          icon={TrendingUp}
          title="No demand forecast generated yet"
          description="Click 'Recalculate Forecast' to train XGBoost on your historical meal sales."
        />
      ) : (
        <>
          {latest.insufficient_data && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/35 bg-amber-500/12 p-4 text-xs text-amber-200">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Insufficient Historical Data Warning</div>
                <p className="mt-0.5">
                  Fewer than 14 unique service days were available in PostgreSQL. Predictions below carry wider uncertainty until more daily meal sales are logged.
                </p>
              </div>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-8">
              <CardHeader>
                <CardTitle>Historical vs Predicted Meal Demand</CardTitle>
                <CardDescription>
                  Total servings across all menu items with 80% prediction bounds
                </CardDescription>
              </CardHeader>
              <CardContent className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={combinedChart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#94a3b8" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} />
                    <Tooltip contentStyle={{ backgroundColor: "#0c1410", borderColor: "rgba(46,204,113,0.35)", color: "#f8fafc" }} />
                    <Area
                      type="monotone"
                      dataKey="actual"
                      name="Historical Served"
                      stroke="#64748b"
                      fill="#94a3b8"
                      fillOpacity={0.2}
                    />
                    <Area
                      type="monotone"
                      dataKey="predicted"
                      name="Predicted Servings"
                      stroke="#2ecc71"
                      fill="#2ecc71"
                      fillOpacity={0.22}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card className="lg:col-span-4">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#2ecc71]" />
                  Model Performance & AI Summary
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl bg-white/[0.04] p-3 border border-white/10">
                    <div className="text-[11px] text-slate-400">Validation MAE</div>
                    <div className="text-lg font-bold text-white tabular-nums">
                      {latest.model_metrics?.mae !== undefined
                        ? `${latest.model_metrics.mae} srv`
                        : "N/A"}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.04] p-3 border border-white/10">
                    <div className="text-[11px] text-slate-400">Validation RMSE</div>
                    <div className="text-lg font-bold text-white tabular-nums">
                      {latest.model_metrics?.rmse !== undefined
                        ? `${latest.model_metrics.rmse} srv`
                        : "N/A"}
                    </div>
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-slate-300 whitespace-pre-line">
                  {latest.ai_summary || "No narrative summary generated."}
                </p>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle>Dish-Level Daily Predictions (Next {latest.horizon_days} Days)</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto max-h-96">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-xs text-slate-400">
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Menu Item</th>
                      <th className="py-2 pr-3">Predicted Servings</th>
                      <th className="py-2 pr-3">80% Interval</th>
                      <th className="py-2">Confidence</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {(latest.forecast_results || []).slice(0, 60).map((r) => (
                      <tr key={r.id}>
                        <td className="py-2 pr-3 text-xs text-slate-400">{r.forecast_date}</td>
                        <td className="py-2 pr-3 font-medium text-white">
                          {r.menu_items?.name || "Menu Item"}
                        </td>
                        <td className="py-2 pr-3 font-semibold text-white tabular-nums">
                          {Math.round(r.predicted_servings)}
                        </td>
                        <td className="py-2 pr-3 text-xs text-slate-400 tabular-nums">
                          {r.lower_bound_servings !== null
                            ? `${Math.round(r.lower_bound_servings)} – ${Math.round(r.upper_bound_servings || 0)}`
                            : "—"}
                        </td>
                        <td className="py-2">
                          <Badge variant="outline">
                            {r.confidence_score ? `${Math.round(r.confidence_score * 100)}%` : "—"}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle>Predicted Ingredient Requirements</CardTitle>
                <CardDescription>
                  Total ingredient demand over the {latest.horizon_days}-day forecast vs current stock
                </CardDescription>
              </CardHeader>
              <CardContent className="divide-y divide-white/10 max-h-96 overflow-y-auto">
                {ingredientReqs.length === 0 ? (
                  <p className="text-xs text-slate-400">No linked ingredient recipes found.</p>
                ) : (
                  ingredientReqs.map((row) => (
                    <div key={row.id} className="flex items-center justify-between py-2.5 text-xs">
                      <div>
                        <div className="font-medium text-white">{row.ingredient.name}</div>
                        <div className="text-slate-400">
                          Stock: {row.prediction.availableStock} {row.ingredient.unit}
                        </div>
                      </div>
                      <div className="text-right tabular-nums">
                        <div className="font-semibold text-[#86efac]">
                          Req: {row.prediction.expectedUsage.toFixed(1)} {row.ingredient.unit}
                        </div>
                        {row.prediction.suggestedReplenishment > 0 && (
                          <div className="text-amber-400">
                            Order +{row.prediction.suggestedReplenishment.toFixed(1)}{" "}
                            {row.ingredient.unit}
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

export default function ForecastingPage() {
  return (
    <AppShell
      title="AI Demand Forecasting"
      subtitle="XGBoost meal demand modeling, ingredient requirement projection, and Gemini interpretation"
    >
      <ForecastingContent />
    </AppShell>
  );
}
