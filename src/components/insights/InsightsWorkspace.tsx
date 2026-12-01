"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, DollarSign, Loader2, Sparkles, UtensilsCrossed } from "lucide-react";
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

function InsightsInner({ activeTab }: { activeTab: InsightTab }) {
  const { activeRestaurant } = useRestaurant();
  const [recommendations, setRecommendations] = React.useState<Recommendation[]>([]);
  const [anomalies, setAnomalies] = React.useState<AnomalyEvent[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [generating, setGenerating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [banner, setBanner] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    if (!activeRestaurant) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/v1/ai/recommendations?restaurantId=${activeRestaurant.id}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load AI insights");
      setRecommendations(json.recommendations || []);
      setAnomalies(json.anomalies || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error loading AI insights");
    } finally {
      setLoading(false);
    }
  }, [activeRestaurant]);

  React.useEffect(() => {
    loadData();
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

  const filteredRecs = recommendations.filter((r) => {
    if (activeTab === "menu") return r.category === "menu";
    if (activeTab === "cost") return r.category === "cost" || r.category === "waste_reduction";
    return true;
  });

  const tabs: Array<{ id: InsightTab; label: string; href: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "all", label: "All Insights", href: "/ai-insights", icon: Sparkles },
    { id: "menu", label: "Menu Optimization", href: "/ai-insights/menu", icon: UtensilsCrossed },
    { id: "anomalies", label: "Waste Anomalies", href: "/ai-insights/anomalies", icon: AlertTriangle },
    { id: "cost", label: "Cost Optimization", href: "/ai-insights/cost", icon: DollarSign },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#e2e8e4] bg-white p-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <Link
                key={tab.id}
                href={tab.href}
                className={cn(
                  "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                  active
                    ? "bg-[#0f3d2e] text-white"
                    : "text-slate-600 hover:bg-slate-100"
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </Link>
            );
          })}
        </div>

        <Button onClick={handleRunAnalysis} disabled={generating}>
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
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-[#0f3d2e]">
          {banner}
        </div>
      )}

      {error && <ErrorState message={error} onRetry={loadData} />}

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
                    <Badge variant={a.severity === "critical" || a.severity === "high" ? "danger" : "warning"}>
                      {a.severity}
                    </Badge>
                  </div>
                  <CardDescription>
                    {a.anomaly_category.replace(/_/g, " ")} • {formatDateTime(a.detected_at)}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-[#f8faf9] p-2.5 border border-[#e2e8e4] tabular-nums">
                    <div>
                      <div className="text-slate-500">Actual</div>
                      <div className="font-semibold text-slate-900">
                        {a.actual_measurement} {a.unit}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Baseline</div>
                      <div className="font-semibold text-slate-900">
                        {a.expected_baseline} {a.unit}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Deviation</div>
                      <div className="font-semibold text-red-700">+{a.deviation_pct}%</div>
                    </div>
                  </div>
                  <p className="text-slate-700">{a.explanation}</p>
                  <div className="rounded-lg bg-emerald-50/70 p-2.5 text-[#0f3d2e]">
                    <span className="font-semibold">Suggested investigation: </span>
                    {a.suggested_investigation}
                  </div>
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
                <p className="text-slate-600">{rec.description}</p>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-2.5 text-[#0f3d2e]">
                  <span className="font-semibold">Recommended action: </span>
                  {rec.recommendation}
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                  <span>Impact: {rec.estimated_impact || "Scenario estimate"}</span>
                  {rec.estimated_financial_impact !== null && (
                    <span className="font-semibold text-emerald-700">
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
