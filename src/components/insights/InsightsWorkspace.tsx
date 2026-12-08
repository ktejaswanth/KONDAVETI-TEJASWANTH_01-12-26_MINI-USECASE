"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, Check, DollarSign, Loader2, Sparkles, UtensilsCrossed } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { useRestaurant } from "@/components/layout/RestaurantContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-views";
import { cn, formatCurrency, formatDateTime } from "@/lib/utils";

type InsightTab = "all" | "menu" | "anomalies" | "cost";

interface Recommendation {
  id: string;
  title: string;
  category: string;
  description: string;
  recommendation: string;
  priority: string;
  confidence: number | null;
  estimated_impact: string | null;
  estimated_financial_impact: number | null;
  status: string;
  source_module: string;
  created_at: string;
}

interface AnomalyEvent {
  id: string;
  anomaly_category: string;
  detected_at: string;
  affected_entity_name: string;
  actual_measurement: number;
  expected_baseline: number;
  deviation_pct: number;
  unit: string;
  severity: string;
  explanation: string;
  suggested_investigation: string;
  status: string;
}

interface MenuStatItem {
  id: string;
  name: string;
  selling_price: number;
  costPerServing: number;
  marginPct: number;
}

interface WasteAnalyticsSnapshot {
  kpis: { financialLoss: number; totalWasteKg: number; totalRevenue: number };
  charts: {
    wasteByCategory: Array<{ category: string; wasteKg: number }>;
    mostWastedDishes: Array<{ name: string; wasteKg: number; cost: number }>;
  };
}

function InsightsInner({ activeTab }: { activeTab: InsightTab }) {
  const { activeRestaurant } = useRestaurant();
  const [recommendations, setRecommendations] = React.useState<Recommendation[]>([]);
  const [anomalies, setAnomalies] = React.useState<AnomalyEvent[]>([]);
  const [menuItems, setMenuItems] = React.useState<MenuStatItem[]>([]);
  const [analytics, setAnalytics] = React.useState<WasteAnalyticsSnapshot | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [generating, setGenerating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [banner, setBanner] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    if (!activeRestaurant) return;
    setError(null);
    try {
      const [recRes, menuRes, anaRes] = await Promise.all([
        fetch(`/api/v1/ai/recommendations?restaurantId=${activeRestaurant.id}`, {
          cache: "no-store",
        }),
        fetch(`/api/v1/menu?restaurantId=${activeRestaurant.id}`, { cache: "no-store" }),
        fetch(`/api/v1/waste/analytics?restaurantId=${activeRestaurant.id}&days=30`, {
          cache: "no-store",
        }),
      ]);
      const [json, menuJson, anaJson] = await Promise.all([
        recRes.json(),
        menuRes.json(),
        anaRes.json(),
      ]);
      if (!recRes.ok) throw new Error(json.error || "Failed to load AI insights");
      setRecommendations(json.recommendations || []);
      setAnomalies(json.anomalies || []);
      setMenuItems(menuJson.items || []);
      if (anaRes.ok) setAnalytics(anaJson);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error loading AI insights");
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

  async function handleRunAnalysis() {
    if (!activeRestaurant) return;
    setGenerating(true);
    setError(null);
    setBanner(null);
    try {
      const res = await fetch("/api/v1/ai/insights/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurantId: activeRestaurant.id,
          mode: activeTab,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Analysis failed");
      setBanner(
        `Generated ${json.recommendationsCreated} recommendations and detected ${json.anomaliesDetected} anomalies.${
          json.warnings?.length ? ` Notes: ${json.warnings.join(" | ")}` : ""
        }`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run AI analysis");
    } finally {
      setGenerating(false);
    }
  }

  async function handleAnomalyStatus(
    anomalyId: string,
    status: "acknowledged" | "resolved" | "dismissed"
  ) {
    if (!activeRestaurant) return;
    const res = await fetch("/api/v1/ai/recommendations", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        restaurantId: activeRestaurant.id,
        anomalyId,
        status,
      }),
    });
    if (res.ok) await loadData();
  }

  const filteredRecs = recommendations.filter((r) => {
    if (activeTab === "menu") return r.category === "menu";
    if (activeTab === "cost") return r.category === "cost" || r.category === "waste_reduction";
    return true;
  });

  const tabs: Array<{
    id: InsightTab;
    label: string;
    href: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "all", label: "All Insights", href: "/ai-insights", icon: Sparkles },
    { id: "menu", label: "Menu Optimization", href: "/ai-insights/menu", icon: UtensilsCrossed },
    { id: "anomalies", label: "Waste Anomalies", href: "/ai-insights/anomalies", icon: AlertTriangle },
    { id: "cost", label: "Cost Optimization", href: "/ai-insights/cost", icon: DollarSign },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 rounded-2xl border border-white/10 bg-white/[0.04] p-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <Link
                key={tab.id}
                href={tab.href}
                className={cn(
                  "flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors",
                  active
                    ? "bg-[#2ecc71] text-[#051a0d] font-semibold"
                    : "text-slate-300 hover:bg-white/[0.07] hover:text-white"
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </Link>
            );
          })}
        </div>

        <Button onClick={handleRunAnalysis} disabled={generating} data-tour="insights.submit">
          {generating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Running Gemini & Isolation Forest...
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              Run AI Insights & Anomaly Scan
            </>
          )}
        </Button>
      </div>

      {banner && (
        <div className="rounded-xl border border-[#2ecc71]/35 bg-[#2ecc71]/12 p-3 text-xs text-[#86efac]">
          {banner}
        </div>
      )}

      {error && <ErrorState message={error} onRetry={loadData} />}

      {/* Tab-specific analytical summaries from PostgreSQL */}
      {activeTab === "menu" && menuItems.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Menu Performance & Margin Matrix</CardTitle>
            <CardDescription>
              Historical menu economics reviewed before approving any AI menu suggestions
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-slate-400">
                  <th className="py-2 pr-3">Dish</th>
                  <th className="py-2 pr-3">Selling Price</th>
                  <th className="py-2 pr-3">Cost / Serving</th>
                  <th className="py-2">Gross Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {menuItems.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2 pr-3 font-medium text-white">{m.name}</td>
                    <td className="py-2 pr-3 tabular-nums">
                      {formatCurrency(m.selling_price, activeRestaurant?.currency)}
                    </td>
                    <td className="py-2 pr-3 tabular-nums">
                      {formatCurrency(m.costPerServing, activeRestaurant?.currency)}
                    </td>
                    <td className="py-2">
                      <Badge variant={m.marginPct >= 65 ? "success" : "warning"}>
                        {m.marginPct}%
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {activeTab === "cost" && analytics && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <CardContent className="p-4">
              <div className="text-xs text-slate-400">30-Day Waste Financial Loss</div>
              <div className="mt-1 text-2xl font-bold text-red-400 tabular-nums">
                {formatCurrency(analytics.kpis.financialLoss, activeRestaurant?.currency)}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                Across {analytics.kpis.totalWasteKg} kg measured waste
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-xs text-slate-400">Waste as % of Revenue</div>
              <div className="mt-1 text-2xl font-bold text-white tabular-nums">
                {analytics.kpis.totalRevenue > 0
                  ? `${((analytics.kpis.financialLoss / analytics.kpis.totalRevenue) * 100).toFixed(1)}%`
                  : "0%"}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                Revenue: {formatCurrency(analytics.kpis.totalRevenue, activeRestaurant?.currency)}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-xs text-slate-400">Top Loss Dish (30d)</div>
              <div className="mt-1 text-lg font-bold text-[#86efac] truncate">
                {analytics.charts.mostWastedDishes[0]?.name || "None"}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                {analytics.charts.mostWastedDishes[0]
                  ? formatCurrency(
                      analytics.charts.mostWastedDishes[0].cost,
                      activeRestaurant?.currency
                    )
                  : "No dish loss recorded"}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {loading ? (
        <LoadingState />
      ) : activeTab === "anomalies" ? (
        anomalies.length === 0 ? (
          <EmptyState
            icon={AlertTriangle}
            title="No anomalies detected"
            description="Run an Isolation Forest scan to check for unexpected waste spikes or prep-vs-served gaps."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {anomalies.map((a) => (
              <Card key={a.id}>
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle>{a.affected_entity_name}</CardTitle>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="outline">{a.status}</Badge>
                      <Badge
                        variant={
                          a.severity === "critical" || a.severity === "high" ? "danger" : "warning"
                        }
                      >
                        {a.severity}
                      </Badge>
                    </div>
                  </div>
                  <CardDescription>
                    {a.anomaly_category.replace(/_/g, " ")} • {formatDateTime(a.detected_at)}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-white/[0.04] p-2.5 border border-white/10 tabular-nums">
                    <div>
                      <div className="text-slate-400">Actual</div>
                      <div className="font-semibold text-white">
                        {a.actual_measurement} {a.unit}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Baseline</div>
                      <div className="font-semibold text-white">
                        {a.expected_baseline} {a.unit}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Deviation</div>
                      <div className="font-semibold text-red-400">+{a.deviation_pct}%</div>
                    </div>
                  </div>
                  <p className="text-slate-300">{a.explanation}</p>
                  <div className="rounded-xl border border-[#2ecc71]/25 bg-[#2ecc71]/10 p-2.5 text-[#86efac]">
                    <span className="font-semibold">Suggested investigation: </span>
                    {a.suggested_investigation}
                  </div>
                  {a.status === "open" && (
                    <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleAnomalyStatus(a.id, "acknowledged")}
                      >
                        Acknowledge
                      </Button>
                      <Button
                        size="sm"
                        variant="emerald"
                        onClick={() => handleAnomalyStatus(a.id, "resolved")}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Resolve
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleAnomalyStatus(a.id, "dismissed")}
                      >
                        Dismiss
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )
      ) : filteredRecs.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="No insights generated for this view yet"
          description="Click 'Run AI Insights & Anomaly Scan' above to analyze your menu, waste, and cost records with Gemini."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredRecs.map((rec) => (
            <Card key={rec.id}>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle>{rec.title}</CardTitle>
                  <Badge variant={rec.priority === "critical" ? "danger" : "warning"}>
                    {rec.priority}
                  </Badge>
                </div>
                <CardDescription>
                  {rec.category.replace(/_/g, " ")} • {rec.source_module} • Status: {rec.status}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                <p className="text-slate-300">{rec.description}</p>
                <div className="rounded-xl border border-[#2ecc71]/30 bg-[#2ecc71]/10 p-2.5 text-[#86efac]">
                  <span className="font-semibold">Recommended action: </span>
                  {rec.recommendation}
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                  <span>Impact: {rec.estimated_impact || "Scenario estimate"}</span>
                  {rec.estimated_financial_impact !== null && (
                    <span className="font-semibold text-[#2ecc71]">
                      {formatCurrency(rec.estimated_financial_impact, activeRestaurant?.currency)}
                    </span>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function InsightsWorkspace({ tab }: { tab: InsightTab }) {
  const titles: Record<InsightTab, { title: string; subtitle: string }> = {
    all: {
      title: "AI Insights",
      subtitle: "Gemini operational intelligence and Scikit-learn Isolation Forest anomaly scans",
    },
    menu: {
      title: "AI Menu Optimization",
      subtitle: "Portion sizing, dish waste ratios, and recipe profitability analysis",
    },
    anomalies: {
      title: "Waste Anomaly Detection",
      subtitle: "Isolation Forest outlier detection across waste, prep gaps, and stock adjustments",
    },
    cost: {
      title: "AI Cost Optimization",
      subtitle: "Financial loss breakdown and scenario-based savings opportunities",
    },
  };

  return (
    <AppShell title={titles[tab].title} subtitle={titles[tab].subtitle}>
      <InsightsInner activeTab={tab} />
    </AppShell>
  );
}
