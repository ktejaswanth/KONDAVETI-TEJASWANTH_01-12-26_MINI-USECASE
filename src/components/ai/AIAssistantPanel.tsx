"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Bot,
  Boxes,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Leaf,
  Loader2,
  MessageSquare,
  PlayCircle,
  Send,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn, formatCurrency, formatNumber } from "@/lib/utils";
import { useRestaurant, type AiFeatureTab } from "@/components/layout/RestaurantContext";

interface FeatureTabDef {
  id: AiFeatureTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  route: string;
}

export const AI_FEATURE_TABS: FeatureTabDef[] = [
  { id: "chat", label: "Gemini AI Chat", shortLabel: "Chat", icon: MessageSquare, route: "/ai-assistant" },
  { id: "vision", label: "1. AI Food Waste Vision", shortLabel: "Waste Vision", icon: Camera, route: "/ai-vision" },
  { id: "insights", label: "2. Waste Analysis & Insights", shortLabel: "Waste Insights", icon: Sparkles, route: "/ai-insights" },
  { id: "forecasting", label: "3. Demand Forecasting", shortLabel: "Forecasting", icon: TrendingUp, route: "/forecasting" },
  { id: "inventory", label: "4. Inventory Predictions", shortLabel: "Inventory AI", icon: Boxes, route: "/inventory" },
  { id: "expiry", label: "5. Expiry & Low-Stock", shortLabel: "Expiry Alerts", icon: AlertTriangle, route: "/inventory" },
  { id: "preparation", label: "6. Preparation Recommendations", shortLabel: "Prep AI", icon: ClipboardCheck, route: "/preparation-planner" },
  { id: "decisions", label: "7. AI Decision Center", shortLabel: "Decisions", icon: ShieldCheck, route: "/ai-decision-center" },
  { id: "anomalies", label: "8. Anomaly Detection", shortLabel: "Anomalies", icon: Activity, route: "/ai-insights/anomalies" },
  { id: "sustainability", label: "9. Sustainability Analysis", shortLabel: "Sustainability", icon: Leaf, route: "/sustainability" },
];

export function AIAssistantPanel() {
  const {
    activeRestaurant,
    isAuthenticated,
    aiPanelOpen,
    aiPanelTab,
    openAiPanel,
    closeAiPanel,
    startTour,
  } = useRestaurant();

  // Chat state
  const [conversationId, setConversationId] = React.useState<string | null>(null);
  const [messages, setMessages] = React.useState<Array<{ id: string; role: "user" | "assistant"; content: string }>>([]);
  const [chatInput, setChatInput] = React.useState("");
  const [streaming, setStreaming] = React.useState(false);
  const [chatError, setChatError] = React.useState<string | null>(null);

  // Shared feature state
  const [loadingTab, setLoadingTab] = React.useState(false);
  const [actionBusy, setActionBusy] = React.useState(false);
  const [tabError, setTabError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  // Per-feature real data payloads
  const [visionImages, setVisionImages] = React.useState<Array<{ id: string; original_filename: string; food_category: string | null; estimated_leftover_percentage: number | null; detection_status: string; annotatedUrl: string | null }>>([]);
  const [visionFile, setVisionFile] = React.useState<File | null>(null);

  const [recommendations, setRecommendations] = React.useState<Array<{ id: string; title: string; category: string; priority: string; status: string; recommendation: string; estimated_impact: string }>>([]);
  const [anomalies, setAnomalies] = React.useState<Array<{ id: string; affected_entity_name: string; anomaly_category: string; severity: string; status: string; explanation: string; deviation_pct: number }>>([]);
  const [forecasts, setForecasts] = React.useState<Array<{ id: string; horizon_days: number; model_name: string; ai_summary: string | null; insufficient_data: boolean; status?: string; model_metrics?: Record<string, unknown> }>>([]);
  const [inventoryRows, setInventoryRows] = React.useState<Array<{ id: string; quantity_on_hand: number; nearest_expiry_date: string | null; expiryDays: number | null; expiryRisk: string; ingredient: { id: string; name: string; unit: string; safety_stock: number }; prediction: { expectedUsage: number; suggestedReplenishment: number; daysRemaining: number | null; status: string } }>>([]);
  const [inventoryRiskSummary, setInventoryRiskSummary] = React.useState<string | null>(null);
  const [prepPlans, setPrepPlans] = React.useState<Array<{ id: string; plan_date: string; meal_period: string; status: string; optimization_notes: string | null; preparation_plan_items?: Array<{ id: string; predicted_demand_servings: number; recommended_prep_servings: number; menu_items?: { name: string } | null }> }>>([]);
  const [sustainabilityData, setSustainabilityData] = React.useState<{ measuredWasteKg: number; monthlyTargetKg: number; estimatedImpact: { foodSavedKg: number; estimatedCo2eAvoidedKg: number; estimatedWaterSavedLiters: number } } | null>(null);

  const loadTabData = React.useCallback(async () => {
    if (!aiPanelOpen || !activeRestaurant || !isAuthenticated) return;
    setTabError(null);
    setNotice(null);
    if (aiPanelTab === "chat") return;

    setLoadingTab(true);
    try {
      if (aiPanelTab === "vision") {
        const res = await fetch(`/api/v1/ai/vision/analyze?restaurantId=${activeRestaurant.id}`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load vision scans");
        setVisionImages(json.images || []);
      } else if (aiPanelTab === "insights" || aiPanelTab === "anomalies") {
        const res = await fetch(`/api/v1/ai/recommendations?restaurantId=${activeRestaurant.id}`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load recommendations");
        setRecommendations(json.recommendations || []);
        setAnomalies(json.anomalies || []);
      } else if (aiPanelTab === "decisions") {
        const res = await fetch(`/api/v1/ai/decisions?restaurantId=${activeRestaurant.id}`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load decisions");
        setRecommendations(json.recommendations || []);
      } else if (aiPanelTab === "forecasting") {
        const res = await fetch(`/api/v1/forecasting?restaurantId=${activeRestaurant.id}`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load forecasts");
        setForecasts(json.forecasts || []);
      } else if (aiPanelTab === "inventory" || aiPanelTab === "expiry") {
        const res = await fetch(`/api/v1/inventory?restaurantId=${activeRestaurant.id}`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load inventory predictions");
        setInventoryRows(json.inventory || []);
      } else if (aiPanelTab === "preparation") {
        const res = await fetch(`/api/v1/preparation-planner?restaurantId=${activeRestaurant.id}`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load prep plans");
        setPrepPlans(json.plans || []);
      } else if (aiPanelTab === "sustainability") {
        const res = await fetch(`/api/v1/sustainability?restaurantId=${activeRestaurant.id}`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load sustainability data");
        setSustainabilityData(json);
      }
    } catch (err) {
      setTabError(err instanceof Error ? err.message : "Failed to load AI data");
    } finally {
      setLoadingTab(false);
    }
  }, [aiPanelOpen, aiPanelTab, activeRestaurant, isAuthenticated]);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!cancelled) await loadTabData();
    })();
    return () => {
      cancelled = true;
    };
  }, [loadTabData]);

  async function handleSendChat(promptText?: string) {
    const text = (promptText ?? chatInput).trim();
    if (!text || !activeRestaurant || streaming) return;
    setChatError(null);
    if (!promptText) setChatInput("");
    setStreaming(true);

    const userMsgId = `u-${crypto.randomUUID()}`;
    const assistantMsgId = `a-${crypto.randomUUID()}`;
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "user", content: text },
      { id: "pending", role: "assistant", content: "" },
    ]);

    try {
      const res = await fetch("/api/v1/ai/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          restaurantId: activeRestaurant.id,
          conversationId,
          message: text,
        }),
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || "Chat request failed");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() || "";
        for (const chunk of chunks) {
          const line = chunk.trim();
          if (!line.startsWith("data:")) continue;
          const payload = JSON.parse(line.slice(5).trim());
          if (payload.type === "delta") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === "pending" ? { ...m, content: m.content + payload.text } : m
              )
            );
          } else if (payload.type === "done") {
            setConversationId(payload.conversationId);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === "pending"
                  ? { id: payload.message?.id || assistantMsgId, role: "assistant", content: payload.message?.content || m.content }
                  : m
              )
            );
          } else if (payload.type === "error") {
            throw new Error(payload.error || "Assistant error");
          }
        }
      }
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== "pending"));
      setChatError(err instanceof Error ? err.message : "Failed to reach Gemini assistant");
    } finally {
      setStreaming(false);
    }
  }

  async function handleVisionUpload() {
    if (!activeRestaurant || !visionFile) return;
    setActionBusy(true);
    setTabError(null);
    setNotice(null);
    try {
      const form = new FormData();
      form.append("restaurantId", activeRestaurant.id);
      form.append("file", visionFile);
      const res = await fetch("/api/v1/ai/vision/analyze", { method: "POST", body: form });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Vision upload failed");
      setVisionFile(null);
      setNotice("Plate image analyzed. Review or verify details in AI Vision Studio.");
      await loadTabData();
    } catch (err) {
      setTabError(err instanceof Error ? err.message : "Vision analysis failed");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleRunInsights(mode: "all" | "anomalies") {
    if (!activeRestaurant) return;
    setActionBusy(true);
    setTabError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/v1/ai/insights/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: activeRestaurant.id, mode }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Insights scan failed");
      setNotice(
        mode === "anomalies"
          ? `Anomaly scan finished (${(json.anomalies || []).length} new anomalies).`
          : `Generated ${(json.recommendations || []).length} recommendations.`
      );
      await loadTabData();
    } catch (err) {
      setTabError(err instanceof Error ? err.message : "Failed to run AI scan");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleGenerateForecast(horizonDays: 7 | 14 | 30) {
    if (!activeRestaurant) return;
    setActionBusy(true);
    setTabError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/v1/forecasting/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: activeRestaurant.id, horizonDays }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Forecasting failed");
      setNotice(`Generated ${horizonDays}-day XGBoost demand forecast.`);
      await loadTabData();
    } catch (err) {
      setTabError(err instanceof Error ? err.message : "Forecast generation failed");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleInventoryAction(action: "scan_alerts" | "explain_risk") {
    if (!activeRestaurant) return;
    setActionBusy(true);
    setTabError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/v1/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: activeRestaurant.id, action }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Inventory AI action failed");
      if (action === "scan_alerts") {
        setNotice(`Scanned inventory: ${json.created || 0} alert notifications created.`);
      } else {
        setInventoryRiskSummary(json.explanation?.summary || "Risk summary updated.");
      }
    } catch (err) {
      setTabError(err instanceof Error ? err.message : "Inventory action failed");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleGeneratePrepPlan() {
    if (!activeRestaurant) return;
    setActionBusy(true);
    setTabError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/v1/preparation-planner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: activeRestaurant.id, action: "generate" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to generate prep plan");
      setNotice("Optimized preparation plan generated.");
      await loadTabData();
    } catch (err) {
      setTabError(err instanceof Error ? err.message : "Prep optimization failed");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleDecision(id: string, decision: "approve" | "reject") {
    if (!activeRestaurant) return;
    setActionBusy(true);
    setTabError(null);
    try {
      const res = await fetch(`/api/v1/ai/decisions/${id}/${decision}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: activeRestaurant.id }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Decision update failed");
      await loadTabData();
    } catch (err) {
      setTabError(err instanceof Error ? err.message : "Decision failed");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleAnomalyStatus(anomalyId: string, status: "acknowledged" | "resolved" | "dismissed") {
    if (!activeRestaurant) return;
    setActionBusy(true);
    try {
      const res = await fetch("/api/v1/ai/recommendations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: activeRestaurant.id, anomalyId, status }),
      });
      if (res.ok) await loadTabData();
    } finally {
      setActionBusy(false);
    }
  }

  async function handleSaveSustainabilitySnapshot() {
    if (!activeRestaurant) return;
    setActionBusy(true);
    setTabError(null);
    try {
      const res = await fetch("/api/v1/sustainability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: activeRestaurant.id }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Snapshot failed");
      setNotice("Saved current month's sustainability snapshot to PostgreSQL.");
      await loadTabData();
    } catch (err) {
      setTabError(err instanceof Error ? err.message : "Snapshot failed");
    } finally {
      setActionBusy(false);
    }
  }

  if (!aiPanelOpen) return null;

  const activeTabDef = AI_FEATURE_TABS.find((t) => t.id === aiPanelTab) || AI_FEATURE_TABS[0];
  const atRiskRows = inventoryRows.filter(
    (r) =>
      r.prediction.status === "critical" ||
      r.prediction.status === "low" ||
      r.expiryRisk === "high" ||
      r.expiryRisk === "medium"
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="TrayTrack AI Robot Station"
      className="fixed inset-0 z-50 flex items-center justify-end bg-black/60 backdrop-blur-xs p-3 sm:p-5"
    >
      <div className="flex h-full max-h-[860px] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-[#2ecc71]/30 bg-[#0a110d]/95 text-slate-100 shadow-[0_0_60px_rgba(0,0,0,0.75)] backdrop-blur-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4 bg-[#0d1912]/80">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#2ecc71]/40 bg-[#2ecc71]/15 text-[#2ecc71]">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-white">AI Robot Command Station</h2>
                <Badge>9 AI Capabilities</Badge>
              </div>
              <p className="text-xs text-slate-400">
                Grounded Gemini, YOLO/OpenCV Vision, XGBoost, Isolation Forest & SciPy Prep
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                closeAiPanel();
                startTour(0);
              }}
            >
              <PlayCircle className="h-3.5 w-3.5 text-[#2ecc71]" />
              Replay Tour
            </Button>
            <button
              type="button"
              onClick={closeAiPanel}
              aria-label="Close AI Assistant"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/[0.05] text-slate-300 hover:bg-white/15 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body: Left Rail of 9 AI Features + Chat, Right Workspace */}
        <div className="flex flex-1 min-h-0 flex-col md:flex-row">
          <aside className="flex md:w-60 shrink-0 md:flex-col gap-1 overflow-x-auto md:overflow-y-auto border-b md:border-b-0 md:border-r border-white/10 p-3 bg-[#080e0b]/70">
            {AI_FEATURE_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = aiPanelTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => openAiPanel(tab.id)}
                  className={cn(
                    "flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium transition-all shrink-0 cursor-pointer",
                    active
                      ? "bg-[#2ecc71]/20 text-white border border-[#2ecc71]/45 shadow-[0_0_16px_rgba(46,204,113,0.18)]"
                      : "text-slate-300 hover:bg-white/[0.06] hover:text-white border border-transparent"
                  )}
                >
                  <Icon className={cn("h-3.5 w-3.5 shrink-0", active ? "text-[#2ecc71]" : "text-slate-400")} />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </aside>

          {/* Feature Content */}
          <div className="flex flex-1 min-w-0 flex-col overflow-y-auto p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-white">{activeTabDef.label}</h3>
                <p className="text-[11px] text-slate-400">
                  {activeRestaurant
                    ? `Active Workspace: ${activeRestaurant.name}`
                    : "Sign in & select a restaurant to run live AI operations."}
                </p>
              </div>
              <Link
                href={activeTabDef.route}
                onClick={closeAiPanel}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.05] px-3 py-1.5 text-[11px] font-medium text-[#86efac] hover:border-[#2ecc71]/50 hover:bg-[#2ecc71]/15"
              >
                Open Full View
                <ExternalLink className="h-3 w-3" />
              </Link>
            </div>

            {!isAuthenticated || !activeRestaurant ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center space-y-3">
                <Bot className="h-9 w-9 text-[#2ecc71]" />
                <div className="text-sm font-semibold text-white">
                  {isAuthenticated ? "No Restaurant Workspace Selected" : "Sign in to Activate Kitchen AI"}
                </div>
                <p className="max-w-md text-xs text-slate-400">
                  All 9 AI features query your tenant-isolated PostgreSQL records, Gemini API, and Python ML models—never simulated data.
                </p>
                <Link
                  href={isAuthenticated ? "/settings" : "/login"}
                  onClick={closeAiPanel}
                >
                  <Button size="sm">
                    {isAuthenticated ? "Create Restaurant Workspace" : "Sign in to TrayTrack"}
                  </Button>
                </Link>
              </div>
            ) : (
              <>
                {tabError && (
                  <div className="rounded-xl border border-red-500/35 bg-red-950/35 px-3.5 py-2.5 text-xs text-red-200">
                    {tabError}
                  </div>
                )}
                {notice && (
                  <div className="rounded-xl border border-[#2ecc71]/35 bg-[#2ecc71]/12 px-3.5 py-2.5 text-xs text-[#86efac]">
                    {notice}
                  </div>
                )}

                {loadingTab ? (
                  <div className="flex items-center justify-center py-14 text-xs text-slate-400 gap-2">
                    <Loader2 className="h-4 w-4 animate-spin text-[#2ecc71]" />
                    Loading live AI module data...
                  </div>
                ) : aiPanelTab === "chat" ? (
                  <div className="flex flex-1 flex-col justify-between gap-3 min-h-[380px]">
                    <div className="flex-1 space-y-3 overflow-y-auto pr-1">
                      {messages.length === 0 && (
                        <div className="space-y-3">
                          <div className="rounded-2xl border border-[#2ecc71]/25 bg-[#102218]/65 p-4 text-xs text-slate-200">
                            Ask me anything about waste, dishes, financial losses, low stock, or forecasts—I execute authorized SQL/analytics tools on your restaurant&apos;s live data.
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {[
                              "How much food was wasted today?",
                              "Which ingredients are running low?",
                              "Which dish generated the most waste this month?",
                            ].map((q) => (
                              <button
                                key={q}
                                type="button"
                                onClick={() => void handleSendChat(q)}
                                className="rounded-full border border-white/15 bg-white/[0.05] px-3 py-1.5 text-[11px] text-slate-200 hover:border-[#2ecc71]/50 hover:bg-[#2ecc71]/15 cursor-pointer"
                              >
                                {q}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      {messages.map((m) => (
                        <div
                          key={m.id}
                          className={cn(
                            "rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap",
                            m.role === "user"
                              ? "ml-auto max-w-[82%] bg-[#2ecc71]/20 border border-[#2ecc71]/35 text-white"
                              : "mr-auto max-w-[90%] bg-white/[0.05] border border-white/10 text-slate-200"
                          )}
                        >
                          {m.content || (streaming ? "Analyzing kitchen records..." : "")}
                        </div>
                      ))}
                      {chatError && (
                        <div className="rounded-xl border border-red-500/35 bg-red-950/35 px-3 py-2 text-xs text-red-200">
                          {chatError}
                        </div>
                      )}
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleSendChat();
                      }}
                      className="flex items-center gap-2 border-t border-white/10 pt-3"
                    >
                      <Input
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder="Ask TrayTrack Chef AI..."
                        disabled={streaming}
                      />
                      <Button type="submit" disabled={streaming || !chatInput.trim()}>
                        {streaming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                      </Button>
                    </form>
                  </div>
                ) : aiPanelTab === "vision" ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-white/20 bg-white/[0.03] p-4">
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => setVisionFile(e.target.files?.[0] || null)}
                        className="text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-[#2ecc71]/20 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#86efac]"
                      />
                      <Button
                        size="sm"
                        disabled={!visionFile || actionBusy}
                        onClick={() => void handleVisionUpload()}
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {actionBusy ? "Analyzing..." : "Analyze Plate"}
                      </Button>
                    </div>
                    <div className="space-y-2">
                      {visionImages.length === 0 ? (
                        <p className="text-xs text-slate-400">No plate scans uploaded yet.</p>
                      ) : (
                        visionImages.slice(0, 6).map((img) => (
                          <div
                            key={img.id}
                            className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs"
                          >
                            <div>
                              <div className="font-medium text-white">{img.original_filename}</div>
                              <div className="text-[11px] text-slate-400">
                                {img.food_category || "Pending"} • Leftover:{" "}
                                {img.estimated_leftover_percentage ?? "—"}%
                              </div>
                            </div>
                            <Badge variant={img.detection_status === "verified" ? "success" : "warning"}>
                              {img.detection_status}
                            </Badge>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ) : aiPanelTab === "insights" ? (
                  <div className="space-y-4">
                    <Button size="sm" disabled={actionBusy} onClick={() => void handleRunInsights("all")}>
                      <Sparkles className="h-3.5 w-3.5" />
                      {actionBusy ? "Running Insights..." : "Run Gemini Waste & Cost Insights"}
                    </Button>
                    <div className="space-y-2.5">
                      {recommendations.length === 0 ? (
                        <p className="text-xs text-slate-400">No recommendations yet. Click above to generate insights from live records.</p>
                      ) : (
                        recommendations.slice(0, 6).map((rec) => (
                          <div key={rec.id} className="rounded-xl border border-white/10 bg-white/[0.04] p-3 text-xs space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-white">{rec.title}</span>
                              <Badge>{rec.priority}</Badge>
                            </div>
                            <p className="text-slate-300">{rec.recommendation}</p>
                            {rec.estimated_impact && (
                              <div className="text-[11px] text-[#86efac]">Impact: {rec.estimated_impact}</div>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ) : aiPanelTab === "forecasting" ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-2">
                      {([7, 14, 30] as const).map((h) => (
                        <Button
                          key={h}
                          size="sm"
                          variant="outline"
                          disabled={actionBusy}
                          onClick={() => void handleGenerateForecast(h)}
                        >
                          <TrendingUp className="h-3.5 w-3.5 text-[#2ecc71]" />
                          Run {h}-Day XGBoost Forecast
                        </Button>
                      ))}
                    </div>
                    {forecasts.length === 0 ? (
                      <p className="text-xs text-slate-400">No demand forecasts generated yet.</p>
                    ) : (
                      forecasts.slice(0, 3).map((f) => (
                        <div key={f.id} className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5 text-xs space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-white">
                              {f.horizon_days}-Day Forecast ({f.model_name})
                            </span>
                            <Badge variant={f.status === "failed" ? "danger" : f.insufficient_data ? "warning" : "success"}>
                              {f.status === "failed" ? "Failed" : f.status === "processing" ? "Running" : f.insufficient_data ? "Low History" : "Ready"}
                            </Badge>
                          </div>
                          {f.ai_summary && <p className="text-slate-300 leading-relaxed">{f.ai_summary}</p>}
                        </div>
                      ))
                    )}
                  </div>
                ) : aiPanelTab === "inventory" ? (
                  <div className="space-y-4">
                    <Button size="sm" disabled={actionBusy} onClick={() => void handleInventoryAction("explain_risk")}>
                      <Sparkles className="h-3.5 w-3.5" />
                      {actionBusy ? "Analyzing..." : "Explain Stock Risk with Gemini"}
                    </Button>
                    {inventoryRiskSummary && (
                      <div className="rounded-xl border border-[#2ecc71]/35 bg-[#2ecc71]/10 p-3 text-xs text-slate-100">
                        {inventoryRiskSummary}
                      </div>
                    )}
                    <div className="space-y-2">
                      {inventoryRows.slice(0, 8).map((r) => (
                        <div key={r.id} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs">
                          <div>
                            <div className="font-medium text-white">{r.ingredient.name}</div>
                            <div className="text-[11px] text-slate-400">
                              On hand: {r.quantity_on_hand} {r.ingredient.unit} • Suggested order: {r.prediction.suggestedReplenishment} {r.ingredient.unit}
                            </div>
                          </div>
                          <Badge variant={r.prediction.status === "critical" ? "danger" : r.prediction.status === "low" ? "warning" : "success"}>
                            {r.prediction.status}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : aiPanelTab === "expiry" ? (
                  <div className="space-y-4">
                    <Button size="sm" disabled={actionBusy} onClick={() => void handleInventoryAction("scan_alerts")}>
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {actionBusy ? "Scanning..." : "Scan Expiry & Low-Stock Alerts"}
                    </Button>
                    <div className="space-y-2">
                      {atRiskRows.length === 0 ? (
                        <p className="text-xs text-[#86efac]">No critical expiry or low-stock risks detected.</p>
                      ) : (
                        atRiskRows.map((r) => (
                          <div key={r.id} className="flex items-center justify-between rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2.5 text-xs">
                            <div>
                              <div className="font-medium text-white">{r.ingredient.name}</div>
                              <div className="text-[11px] text-slate-300">
                                Stock: {r.quantity_on_hand} {r.ingredient.unit} (Safety: {r.ingredient.safety_stock})
                                {r.expiryDays !== null ? ` • Expires in ${r.expiryDays}d` : ""}
                              </div>
                            </div>
                            <Badge variant={r.expiryRisk === "high" || r.prediction.status === "critical" ? "danger" : "warning"}>
                              {r.expiryRisk === "high" ? "Expiring Soon" : r.prediction.status}
                            </Badge>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ) : aiPanelTab === "preparation" ? (
                  <div className="space-y-4">
                    <Button size="sm" disabled={actionBusy} onClick={() => void handleGeneratePrepPlan()}>
                      <ClipboardCheck className="h-3.5 w-3.5" />
                      {actionBusy ? "Optimizing..." : "Generate SciPy Prep Plan"}
                    </Button>
                    {prepPlans.length === 0 ? (
                      <p className="text-xs text-slate-400">No preparation plans generated yet.</p>
                    ) : (
                      prepPlans.slice(0, 2).map((plan) => (
                        <div key={plan.id} className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5 text-xs space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-white">
                              {plan.plan_date} ({plan.meal_period.replace("_", " ")})
                            </span>
                            <Badge variant={plan.status === "approved" ? "success" : "warning"}>
                              {plan.status}
                            </Badge>
                          </div>
                          {plan.optimization_notes && <p className="text-slate-300">{plan.optimization_notes}</p>}
                          <div className="space-y-1">
                            {(plan.preparation_plan_items || []).slice(0, 5).map((it) => (
                              <div key={it.id} className="flex justify-between text-slate-200">
                                <span>{it.menu_items?.name || "Dish"}</span>
                                <span className="tabular-nums text-[#86efac]">
                                  Prep {it.recommended_prep_servings} servings
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                ) : aiPanelTab === "decisions" ? (
                  <div className="space-y-2.5">
                    {recommendations.length === 0 ? (
                      <p className="text-xs text-slate-400">No AI decisions in queue.</p>
                    ) : (
                      recommendations.slice(0, 8).map((rec) => (
                        <div key={rec.id} className="rounded-xl border border-white/10 bg-white/[0.04] p-3 text-xs space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-white">{rec.title}</span>
                            <Badge variant={rec.status === "approved" ? "success" : rec.status === "rejected" ? "danger" : "warning"}>
                              {rec.status}
                            </Badge>
                          </div>
                          <p className="text-slate-300">{rec.recommendation}</p>
                          {(rec.status === "pending" || rec.status === "under_review") && (
                            <div className="flex gap-2">
                              <Button size="sm" disabled={actionBusy} onClick={() => void handleDecision(rec.id, "approve")}>
                                <Check className="h-3 w-3" />
                                Approve
                              </Button>
                              <Button size="sm" variant="destructive" disabled={actionBusy} onClick={() => void handleDecision(rec.id, "reject")}>
                                <XCircle className="h-3 w-3" />
                                Reject
                              </Button>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                ) : aiPanelTab === "anomalies" ? (
                  <div className="space-y-4">
                    <Button size="sm" disabled={actionBusy} onClick={() => void handleRunInsights("anomalies")}>
                      <Activity className="h-3.5 w-3.5" />
                      {actionBusy ? "Scanning..." : "Run Isolation Forest Anomaly Scan"}
                    </Button>
                    <div className="space-y-2.5">
                      {anomalies.length === 0 ? (
                        <p className="text-xs text-slate-400">No anomalies recorded yet.</p>
                      ) : (
                        anomalies.slice(0, 6).map((a) => (
                          <div key={a.id} className="rounded-xl border border-white/10 bg-white/[0.04] p-3 text-xs space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-white">{a.affected_entity_name}</span>
                              <Badge variant={a.severity === "critical" || a.severity === "high" ? "danger" : "warning"}>
                                {a.severity} ({a.status})
                              </Badge>
                            </div>
                            <p className="text-slate-300">{a.explanation}</p>
                            {a.status === "open" && (
                              <div className="flex gap-2 pt-1">
                                <Button size="sm" variant="outline" disabled={actionBusy} onClick={() => void handleAnomalyStatus(a.id, "acknowledged")}>
                                  Acknowledge
                                </Button>
                                <Button size="sm" disabled={actionBusy} onClick={() => void handleAnomalyStatus(a.id, "resolved")}>
                                  <CheckCircle2 className="h-3 w-3" />
                                  Resolve
                                </Button>
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ) : aiPanelTab === "sustainability" ? (
                  <div className="space-y-4">
                    <Button size="sm" disabled={actionBusy} onClick={() => void handleSaveSustainabilitySnapshot()}>
                      <Leaf className="h-3.5 w-3.5" />
                      {actionBusy ? "Saving..." : "Save Monthly Snapshot"}
                    </Button>
                    {sustainabilityData && (
                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                          <div className="text-[11px] text-slate-400">Measured Waste (Month)</div>
                          <div className="mt-1 text-lg font-bold text-white tabular-nums">
                            {formatNumber(sustainabilityData.measuredWasteKg, 1)} kg
                          </div>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                          <div className="text-[11px] text-slate-400">Food Saved vs Target</div>
                          <div className="mt-1 text-lg font-bold text-[#2ecc71] tabular-nums">
                            {formatNumber(sustainabilityData.estimatedImpact.foodSavedKg, 1)} kg
                          </div>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                          <div className="text-[11px] text-slate-400">Estimated CO₂e Avoided</div>
                          <div className="mt-1 text-lg font-bold text-[#2ecc71] tabular-nums">
                            {formatNumber(sustainabilityData.estimatedImpact.estimatedCo2eAvoidedKg, 1)} kg
                          </div>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                          <div className="text-[11px] text-slate-400">Est. Water Saved</div>
                          <div className="mt-1 text-lg font-bold text-sky-300 tabular-nums">
                            {formatNumber(sustainabilityData.estimatedImpact.estimatedWaterSavedLiters, 0)} L
                          </div>
                        </div>
                      </div>
                    )}
                    <div className="text-[11px] text-slate-400">
                      Currency: {activeRestaurant.currency} • Estimated using configurable EPA WARM / FAO conversion factors.{" "}
                      <span className="text-slate-300">
                        {formatCurrency(0, activeRestaurant.currency).replace("0.00", "")} impact calculated from verified waste logs.
                      </span>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
