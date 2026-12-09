"use client";

import * as React from "react";
import Link from "next/link";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Camera,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";
import { AIBriefingCard } from "@/components/ai/AIBriefingCard";
import { AppShell } from "@/components/layout/AppShell";
import { useRestaurant } from "@/components/layout/RestaurantContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-views";
import { useRestaurantRealtime } from "@/lib/hooks/useRestaurantRealtime";
import { formatCurrency, formatDateShort, formatNumber } from "@/lib/utils";

interface AnalyticsResponse {
  currency: string;
  windowDays: number;
  kpis: {
    totalWasteKg: number;
    wastePercentage: number;
    financialLoss: number;
    mealsServed: number;
    totalRevenue: number;
    foodSavedKg: number;
    estimatedCo2eAvoidedKg: number;
    inventoryHealthPct: number;
    totalTrackedIngredients: number;
  };
  charts: {
    wasteTrend: Array<{ date: string; wasteKg: number; cost: number }>;
    wasteByCategory: Array<{ category: string; wasteKg: number }>;
    mostWastedDishes: Array<{ name: string; wasteKg: number; cost: number }>;
    actualDemand: Array<{ date: string; served: number; prepared: number }>;
    predictedDemand: Array<{ date: string; predictedServings: number }>;
    ingredientConsumption?: Array<{ name: string; unit: string; consumedQty: number }>;
  };
  pendingRecommendations: Array<{
    id: string;
    title: string;
    category: string;
    priority: string;
    recommendation: string;
    estimated_impact: string;
    created_at: string;
  }>;
  recentActivity?: Array<{
    id: string;
    type: string;
    label: string;
    quantityKg: number;
    cost: number;
    recordedAt: string;
  }>;
}

const PIE_COLORS = ["#2ecc71", "#38bdf8", "#f59e0b", "#a78bfa", "#34d399", "#fb7185"];
const CHART_TOOLTIP_STYLE = {
  backgroundColor: "#0c1410",
  borderColor: "rgba(46, 204, 113, 0.35)",
  color: "#f8fafc",
  borderRadius: "12px",
};

function OverviewContent() {
  const { activeRestaurant } = useRestaurant();
  const [days, setDays] = React.useState(30);
  const [data, setData] = React.useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const fetchAnalytics = React.useCallback(async () => {
    if (!activeRestaurant) return;
    setError(null);
    try {
      const res = await fetch(
        `/api/v1/waste/analytics?restaurantId=${activeRestaurant.id}&days=${days}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load dashboard analytics");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load analytics");
    } finally {
      setLoading(false);
    }
  }, [activeRestaurant, days]);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!cancelled) await fetchAnalytics();
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchAnalytics]);

  useRestaurantRealtime(
    activeRestaurant?.id,
    ["waste_records", "inventory", "ai_recommendations"],
    fetchAnalytics
  );

  if (!activeRestaurant) {
    return <LoadingState label="Checking active restaurant workspace..." />;
  }

  return (
    <div className="space-y-6">
      {/* Control strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Select
            value={String(days)}
            onChange={(e) => setDays(Number(e.target.value))}
            className="w-40"
          >
            <option value="7">Last 7 days</option>
            <option value="14">Last 14 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
          </Select>
          <Button variant="outline" size="sm" onClick={fetchAnalytics}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/ai-vision">
            <Button variant="outline" size="sm">
              <Camera className="h-3.5 w-3.5 text-emerald-600" />
              Scan Leftover Plate
            </Button>
          </Link>
          <Link href="/ai-assistant">
            <Button size="sm">
              <Bot className="h-3.5 w-3.5" />
              Ask TrayTrack AI
            </Button>
          </Link>
        </div>
      </div>

      <AIBriefingCard />

      {loading && !data ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={fetchAnalytics} />
      ) : data ? (
        <>
          {/* 6 KPI Cards — clean typography-first layout */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <Card>
              <CardContent className="p-4">
                <div className="text-xs font-medium text-slate-400">Total Food Waste</div>
                <div className="mt-1.5 text-2xl font-bold text-white tabular-nums">
                  {formatNumber(data.kpis.totalWasteKg, 1)} kg
                </div>
                <div className="mt-1 text-[11px] text-slate-400">
                  Last {data.windowDays} days
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="text-xs font-medium text-slate-400">Unserved Prep Rate</div>
                <div className="mt-1.5 text-2xl font-bold text-white tabular-nums">
                  {data.kpis.wastePercentage}%
                </div>
                <div className="mt-1 text-[11px] text-slate-400">
                  Prepared vs served gap
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="text-xs font-medium text-slate-400">Financial Loss</div>
                <div className="mt-1.5 text-2xl font-bold text-red-400 tabular-nums">
                  {formatCurrency(data.kpis.financialLoss, data.currency)}
                </div>
                <div className="mt-1 text-[11px] text-slate-400">
                  Recorded waste cost
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="text-xs font-medium text-slate-400">Meals Served</div>
                <div className="mt-1.5 text-2xl font-bold text-white tabular-nums">
                  {formatNumber(data.kpis.mealsServed, 0)}
                </div>
                <div className="mt-1 text-[11px] text-slate-400">
                  Rev: {formatCurrency(data.kpis.totalRevenue, data.currency)}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="text-xs font-medium text-slate-400">Food Saved vs Target</div>
                <div className="mt-1.5 text-2xl font-bold text-[#2ecc71] tabular-nums">
                  {formatNumber(data.kpis.foodSavedKg, 1)} kg
                </div>
                <div className="mt-1 text-[11px] text-slate-400">
                  Est. {formatNumber(data.kpis.estimatedCo2eAvoidedKg, 1)} kg CO2e
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="text-xs font-medium text-slate-400">Inventory Health</div>
                <div className="mt-1.5 text-2xl font-bold text-[#4ade80] tabular-nums">
                  {data.kpis.inventoryHealthPct}%
                </div>
                <div className="mt-1 text-[11px] text-slate-400">
                  {data.kpis.totalTrackedIngredients} ingredients tracked
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Primary Charts Grid */}
          <div className="grid gap-5 lg:grid-cols-12">
            <Card className="lg:col-span-8">
              <CardHeader>
                <CardTitle>Waste Trend (kg per day)</CardTitle>
                <CardDescription>
                  Daily measured food waste recorded across all kitchen stations
                </CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                {data.charts.wasteTrend.length === 0 ? (
                  <EmptyState
                    title="No waste trend data yet"
                    description="Log a waste entry or load starter kitchen data to visualize trends."
                  />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.charts.wasteTrend}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" vertical={false} />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#94a3b8" }} />
                      <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} />
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                      <Area
                        type="monotone"
                        dataKey="wasteKg"
                        name="Waste (kg)"
                        stroke="#f59e0b"
                        fill="#f59e0b"
                        fillOpacity={0.2}
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-4">
              <CardHeader>
                <CardTitle>Waste by Category</CardTitle>
                <CardDescription>Proportion of waste weight by root cause</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                {data.charts.wasteByCategory.length === 0 ? (
                  <EmptyState
                    title="No category records"
                    description="Waste categories appear as records are logged."
                  />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.charts.wasteByCategory}
                        dataKey="wasteKg"
                        nameKey="category"
                        innerRadius={48}
                        outerRadius={82}
                        paddingAngle={3}
                      >
                        {data.charts.wasteByCategory.map((_, i) => (
                          <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-5 lg:grid-cols-12">
            <Card className="lg:col-span-6">
              <CardHeader>
                <CardTitle>Most Wasted Menu Items</CardTitle>
                <CardDescription>Top dishes by total recorded waste (kg)</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                {data.charts.mostWastedDishes.length === 0 ? (
                  <EmptyState
                    title="No dish waste logged"
                    description="Associate waste entries with menu items to spot portion or prep issues."
                  />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.charts.mostWastedDishes} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" horizontal={false} />
                      <XAxis type="number" tick={{ fontSize: 11, fill: "#94a3b8" }} />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={130}
                        tick={{ fontSize: 11, fill: "#cbd5e1" }}
                      />
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                      <Bar dataKey="wasteKg" name="Waste (kg)" fill="#f59e0b" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-6">
              <CardHeader>
                <CardTitle>Meals Prepared vs Served</CardTitle>
                <CardDescription>
                  Historical service alignment (run XGBoost on Forecasting for forward curves)
                </CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                {data.charts.actualDemand.length === 0 ? (
                  <EmptyState
                    title="No meal service history"
                    description="Record daily meals prepared and sold in Menu Management."
                  />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.charts.actualDemand.slice(-14)}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" vertical={false} />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#94a3b8" }} />
                      <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} />
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                      <Bar dataKey="prepared" name="Prepared" fill="#64748b" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="served" name="Served" fill="#2ecc71" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Ingredient Consumption & Predicted Demand Charts */}
          <div className="grid gap-5 lg:grid-cols-12">
            <Card className="lg:col-span-6">
              <CardHeader>
                <CardTitle>Ingredient Consumption</CardTitle>
                <CardDescription>
                  Estimated ingredient usage across prepared meals in the selected window
                </CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                {!data.charts.ingredientConsumption ||
                data.charts.ingredientConsumption.length === 0 ? (
                  <EmptyState
                    title="No recipe consumption data"
                    description="Link ingredients to menu items and log meal counts to track usage."
                  />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.charts.ingredientConsumption} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" horizontal={false} />
                      <XAxis type="number" tick={{ fontSize: 11, fill: "#94a3b8" }} />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={140}
                        tick={{ fontSize: 11, fill: "#cbd5e1" }}
                      />
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                      <Bar
                        dataKey="consumedQty"
                        name="Consumed Qty"
                        fill="#38bdf8"
                        radius={[0, 4, 4, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-6">
              <CardHeader>
                <CardTitle>Predicted Demand (Next Horizon)</CardTitle>
                <CardDescription>
                  Latest XGBoost total servings forecast across active menu items
                </CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                {data.charts.predictedDemand.length === 0 ? (
                  <EmptyState
                    title="No forecast generated yet"
                    description="Visit Demand Forecasting and click Recalculate Forecast."
                  />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.charts.predictedDemand}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" vertical={false} />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#94a3b8" }} />
                      <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} />
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                      <Area
                        type="monotone"
                        dataKey="predictedServings"
                        name="Predicted Servings"
                        stroke="#2ecc71"
                        fill="#2ecc71"
                        fillOpacity={0.22}
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Pending AI Decision Center Queue + Recent Activity */}
          <div className="grid gap-5 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>AI Decision Center Queue</CardTitle>
                  <CardDescription>
                    Recommendations awaiting manager review — nothing is auto-applied without approval
                  </CardDescription>
                </div>
                <Link href="/ai-decision-center">
                  <Button variant="outline" size="sm">
                    Open Decision Center
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </CardHeader>
              <CardContent>
                {data.pendingRecommendations.length === 0 ? (
                  <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] p-4 text-xs text-slate-300">
                    <span className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-[#2ecc71]" />
                      No pending recommendations right now. Generate new insights from AI Insights.
                    </span>
                    <Link href="/ai-insights">
                      <Button size="sm" variant="secondary">
                        Run AI Insights
                      </Button>
                    </Link>
                  </div>
                ) : (
                  <div className="divide-y divide-white/10">
                    {data.pendingRecommendations.map((rec) => (
                      <div
                        key={rec.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3"
                      >
                        <div className="space-y-0.5 max-w-xl">
                          <div className="flex items-center gap-2">
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                            <span className="text-sm font-medium text-white">
                              {rec.title}
                            </span>
                            <Badge variant={rec.priority === "critical" ? "danger" : "warning"}>
                              {rec.priority}
                            </Badge>
                          </div>
                          <p className="text-xs text-slate-300">{rec.recommendation}</p>
                        </div>
                        <div className="text-right text-[11px] text-slate-400">
                          <div>{rec.estimated_impact}</div>
                          <div>{formatDateShort(rec.created_at)}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Recent Kitchen Activity</CardTitle>
                  <CardDescription>Latest recorded waste events</CardDescription>
                </div>
                <Link href="/waste">
                  <Button variant="ghost" size="sm">
                    View all
                  </Button>
                </Link>
              </CardHeader>
              <CardContent>
                {!data.recentActivity || data.recentActivity.length === 0 ? (
                  <p className="text-xs text-slate-400">No recent waste activity logged.</p>
                ) : (
                  <div className="divide-y divide-white/10">
                    {data.recentActivity.map((act) => (
                      <div key={act.id} className="flex items-center justify-between py-2.5 text-xs">
                        <div>
                          <div className="font-medium text-white">{act.label}</div>
                          <div className="text-slate-400">
                            {act.type.replace(/_/g, " ")} • {formatDateShort(act.recordedAt)}
                          </div>
                        </div>
                        <div className="text-right tabular-nums">
                          <div className="font-semibold text-white">{act.quantityKg} kg</div>
                          <div className="text-red-400">
                            {formatCurrency(act.cost, data.currency)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <AppShell
      title="Operations Overview"
      subtitle="Live waste, meal demand, inventory health, and approval-gated AI intelligence"
    >
      <OverviewContent />
    </AppShell>
  );
}
