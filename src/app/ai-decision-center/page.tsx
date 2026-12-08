"use client";

import * as React from "react";
import { Check, Clock, Eye, Loader2, ShieldCheck, Sparkles, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { useRestaurant } from "@/components/layout/RestaurantContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-views";
import { useRestaurantRealtime } from "@/lib/hooks/useRestaurantRealtime";
import { formatCurrency, formatDateTime } from "@/lib/utils";

interface DecisionRecommendation {
  id: string;
  title: string;
  category:
    | "inventory"
    | "waste_reduction"
    | "demand"
    | "menu"
    | "anomaly"
    | "cost"
    | "sustainability";
  description: string;
  evidence: Record<string, unknown>;
  recommendation: string;
  priority: "critical" | "high" | "medium" | "low";
  confidence: number | null;
  estimated_impact: string | null;
  estimated_financial_impact: number | null;
  source_module: string;
  status: "pending" | "under_review" | "approved" | "rejected" | "completed";
  created_at: string;
}

interface DecisionLog {
  id: string;
  action: string;
  previous_status: string;
  new_status: string;
  notes: string | null;
  created_at: string;
  profiles?: { full_name?: string; email?: string };
  ai_recommendations?: { title?: string };
}

const SECTIONS: Array<{ key: DecisionRecommendation["category"]; label: string }> = [
  { key: "inventory", label: "1. Critical Inventory Alerts" },
  { key: "waste_reduction", label: "2. Waste Reduction Recommendations" },
  { key: "demand", label: "3. Demand Predictions" },
  { key: "menu", label: "4. Menu Optimization Recommendations" },
  { key: "anomaly", label: "5. Unusual Waste Alerts" },
  { key: "cost", label: "6. Financial Optimization Opportunities" },
  { key: "sustainability", label: "7. Sustainability Improvements" },
];

function DecisionCenterContent() {
  const { activeRestaurant } = useRestaurant();
  const [recommendations, setRecommendations] = React.useState<DecisionRecommendation[]>([]);
  const [logs, setLogs] = React.useState<DecisionLog[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [generating, setGenerating] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [evidenceModal, setEvidenceModal] = React.useState<DecisionRecommendation | null>(null);
  const [confirmDecision, setConfirmDecision] = React.useState<{
    rec: DecisionRecommendation;
    action: "approve" | "reject";
  } | null>(null);
  const [decisionNotes, setDecisionNotes] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    if (!activeRestaurant) return;
    setError(null);
    try {
      const res = await fetch(
        `/api/v1/ai/decisions?restaurantId=${activeRestaurant.id}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load AI Decision Center");
      setRecommendations(json.recommendations || []);
      setLogs(json.decisionLogs || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error loading Decision Center");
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

  useRestaurantRealtime(activeRestaurant?.id, ["ai_recommendations"], loadData);

  async function handleGenerateAll() {
    if (!activeRestaurant) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/ai/insights/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: activeRestaurant.id, mode: "all" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to generate recommendations");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation failed");
    } finally {
      setGenerating(false);
    }
  }

  async function handleDecision(
    id: string,
    action: "approve" | "reject" | "under_review" | "completed",
    notes?: string
  ) {
    if (!activeRestaurant) return;
    setBusyId(id);
    setError(null);
    try {
      let res: Response;
      if (action === "approve" || action === "reject") {
        res = await fetch(`/api/v1/ai/decisions/${id}/${action}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ restaurantId: activeRestaurant.id, notes }),
        });
      } else {
        res = await fetch("/api/v1/ai/decisions", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            restaurantId: activeRestaurant.id,
            recommendationId: id,
            status: action,
            notes,
          }),
        });
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Action failed");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Decision update failed");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <Card className="border-[#2ecc71]/30 bg-[#0e1913]/85">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <ShieldCheck className="h-4 w-4 text-[#2ecc71]" />
              Approval-Gated Operational Governance
            </div>
            <p className="text-xs text-slate-300">
              TrayTrack never auto-modifies prices, recipes, or purchase orders. Every recommendation below requires explicit manager review and logs an immutable audit decision.
            </p>
          </div>
          <Button onClick={handleGenerateAll} disabled={generating}>
            {generating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Analyzing Operations...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Refresh All AI Decisions
              </>
            )}
          </Button>
        </CardContent>
      </Card>

      {error && <ErrorState message={error} onRetry={loadData} />}

      {loading ? (
        <LoadingState />
      ) : recommendations.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="Decision queue is clear"
          description="Click 'Refresh All AI Decisions' to synthesize insights across waste, inventory, menu, cost, and anomalies."
        />
      ) : (
        <div className="space-y-6">
          {SECTIONS.map((sec) => {
            const items = recommendations.filter((r) => r.category === sec.key);
            if (items.length === 0) return null;

            return (
              <div key={sec.key} className="space-y-3">
                <h2 className="text-sm font-semibold text-[#86efac]">{sec.label}</h2>
                <div className="grid gap-4 md:grid-cols-2">
                  {items.map((rec) => (
                    <Card key={rec.id}>
                      <CardHeader>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <CardTitle className="text-base">{rec.title}</CardTitle>
                            <CardDescription>
                              Source: {rec.source_module} • {formatDateTime(rec.created_at)}
                            </CardDescription>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Badge
                              variant={
                                rec.priority === "critical"
                                  ? "danger"
                                  : rec.priority === "high"
                                    ? "warning"
                                    : "secondary"
                              }
                            >
                              {rec.priority}
                            </Badge>
                            <Badge
                              variant={
                                rec.status === "approved" || rec.status === "completed"
                                  ? "success"
                                  : rec.status === "rejected"
                                    ? "danger"
                                    : "outline"
                              }
                            >
                              {rec.status.replace("_", " ")}
                            </Badge>
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-3 text-xs">
                        <p className="text-slate-300">{rec.description}</p>
                        <div className="rounded-xl bg-white/[0.04] p-3 border border-white/10">
                          <div className="font-semibold text-white">Recommendation</div>
                          <p className="mt-0.5 text-slate-300">{rec.recommendation}</p>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                          <span>
                            Confidence:{" "}
                            {rec.confidence !== null
                              ? `${Math.round(rec.confidence * 100)}%`
                              : "N/A"}
                          </span>
                          <span>
                            Est. impact:{" "}
                            {rec.estimated_financial_impact !== null
                              ? formatCurrency(
                                  rec.estimated_financial_impact,
                                  activeRestaurant?.currency
                                )
                              : rec.estimated_impact || "See evidence"}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                          <Button
                            size="sm"
                            variant="emerald"
                            disabled={busyId === rec.id || rec.status === "approved"}
                            onClick={() => {
                              setDecisionNotes("");
                              setConfirmDecision({ rec, action: "approve" });
                            }}
                          >
                            <Check className="h-3.5 w-3.5" />
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId === rec.id || rec.status === "rejected"}
                            onClick={() => {
                              setDecisionNotes("");
                              setConfirmDecision({ rec, action: "reject" });
                            }}
                          >
                            <X className="h-3.5 w-3.5 text-red-600" />
                            Reject
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busyId === rec.id}
                            onClick={() => handleDecision(rec.id, "under_review")}
                          >
                            <Clock className="h-3.5 w-3.5" />
                            Review
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busyId === rec.id}
                            onClick={() => handleDecision(rec.id, "completed")}
                          >
                            Mark Completed
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setEvidenceModal(rec)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            View Evidence
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Confirm Approve / Reject Modal */}
      {confirmDecision && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle>
                {confirmDecision.action === "approve" ? "Approve" : "Reject"} Recommendation
              </CardTitle>
              <CardDescription>{confirmDecision.rec.title}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Manager Audit Notes (optional)
                </label>
                <Textarea
                  rows={2}
                  placeholder="Document reasoning or kitchen instructions..."
                  value={decisionNotes}
                  onChange={(e) => setDecisionNotes(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setConfirmDecision(null)}>
                  Cancel
                </Button>
                <Button
                  variant={confirmDecision.action === "approve" ? "emerald" : "destructive"}
                  onClick={async () => {
                    const target = confirmDecision;
                    setConfirmDecision(null);
                    await handleDecision(
                      target.rec.id,
                      target.action,
                      decisionNotes.trim() || undefined
                    );
                  }}
                >
                  Confirm {confirmDecision.action === "approve" ? "Approval" : "Rejection"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Evidence Modal */}
      {evidenceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <Card className="w-full max-w-lg max-h-[85vh] overflow-y-auto">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Supporting Evidence</CardTitle>
                <CardDescription>{evidenceModal.title}</CardDescription>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setEvidenceModal(null)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-emerald-200">
                {JSON.stringify(evidenceModal.evidence, null, 2)}
              </pre>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Audit Trail */}
      <Card>
        <CardHeader>
          <CardTitle>Decision Audit Trail</CardTitle>
          <CardDescription>Immutable log of manager approvals and rejections</CardDescription>
        </CardHeader>
        <CardContent>
          {logs.length === 0 ? (
            <p className="text-xs text-slate-400">No decisions recorded yet.</p>
          ) : (
            <div className="divide-y divide-white/10">
              {logs.map((log) => (
                <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                  <div>
                    <span className="font-semibold text-white">
                      {log.ai_recommendations?.title || "Recommendation"}
                    </span>{" "}
                    —{" "}
                    <Badge variant={log.action === "approved" ? "success" : "secondary"}>
                      {log.action.replace("_", " ")}
                    </Badge>
                    {log.notes && (
                      <span className="ml-2 text-slate-400">({log.notes})</span>
                    )}
                  </div>
                  <div className="text-slate-400">
                    {log.profiles?.full_name || log.profiles?.email || "Manager"} •{" "}
                    {formatDateTime(log.created_at)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function AiDecisionCenterPage() {
  return (
    <AppShell
      title="AI Decision Center"
      subtitle="Centralized, approval-gated recommendations from every TrayTrack AI & ML module"
    >
      <DecisionCenterContent />
    </AppShell>
  );
}
