"use client";

import * as React from "react";
import { BellRing, Boxes, Loader2, Pencil, RefreshCw, Sparkles, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { useRestaurant } from "@/components/layout/RestaurantContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-views";
import { useRestaurantRealtime } from "@/lib/hooks/useRestaurantRealtime";
import { formatCurrency, formatDateTime, formatNumber } from "@/lib/utils";

interface InventoryRow {
  id: string;
  quantity_on_hand: number;
  incoming_order_quantity: number;
  nearest_expiry_date: string | null;
  expiryDays: number | null;
  expiryRisk: "low" | "medium" | "high";
  ingredient: { id: string; name: string; unit: string; safety_stock: number };
  prediction: {
    expectedUsage: number;
    suggestedReplenishment: number;
    estimatedOrderCost: number;
    daysRemaining: number | null;
    status: "critical" | "low" | "healthy" | "overstocked";
  };
}

interface GeminiRiskResult {
  summary: string;
  atRiskItems: Array<{
    ingredientName: string;
    whyAtRisk: string;
    dependentDishes: string[];
    operationalImpact: string;
  }>;
}

function InventoryContent() {
  const { activeRestaurant } = useRestaurant();
  const [rows, setRows] = React.useState<InventoryRow[]>([]);
  const [transactions, setTransactions] = React.useState<
    Array<{
      id: string;
      transaction_type: string;
      quantity_delta: number;
      quantity_after: number;
      created_at: string;
      ingredients?: { name: string; unit: string };
    }>
  >([]);
  const [horizonDays, setHorizonDays] = React.useState<number | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  // Stock adjustment form
  const [ingredientId, setIngredientId] = React.useState("");
  const [newQuantity, setNewQuantity] = React.useState("");
  const [reason, setReason] = React.useState("received_stock");
  const [notes, setNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  // Incoming/Expiry modal
  const [metaRow, setMetaRow] = React.useState<InventoryRow | null>(null);
  const [incomingQty, setIncomingQty] = React.useState("0");
  const [expiryDate, setExpiryDate] = React.useState("");

  // Gemini risk explanation
  const [explaining, setExplaining] = React.useState(false);
  const [riskAnalysis, setRiskAnalysis] = React.useState<GeminiRiskResult | null>(null);

  const loadData = React.useCallback(async () => {
    if (!activeRestaurant) return;
    setError(null);
    try {
      const res = await fetch(`/api/v1/inventory?restaurantId=${activeRestaurant.id}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load inventory");
      setRows(json.inventory || []);
      setTransactions(json.recentTransactions || []);
      setHorizonDays(json.forecastHorizonDays);
      if (json.inventory?.[0]) {
        setIngredientId((prev) => prev || json.inventory[0].ingredient.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error loading inventory");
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

  useRestaurantRealtime(activeRestaurant?.id, ["inventory"], loadData);

  async function handleAdjust(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRestaurant || !ingredientId) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/v1/inventory/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurantId: activeRestaurant.id,
          ingredientId,
          newQuantity: Number(newQuantity),
          reason,
          notes,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Adjustment failed");
      setNewQuantity("");
      setNotes("");
      setNotice("Stock adjusted and logged to transaction ledger.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Adjustment failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveMeta(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRestaurant || !metaRow) return;
    const res = await fetch("/api/v1/inventory", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        restaurantId: activeRestaurant.id,
        inventoryId: metaRow.id,
        incomingOrderQuantity: Number(incomingQty || 0),
        nearestExpiryDate: expiryDate || null,
      }),
    });
    if (res.ok) {
      setMetaRow(null);
      await loadData();
    }
  }

  async function handleScanAlerts() {
    if (!activeRestaurant) return;
    setNotice(null);
    const res = await fetch("/api/v1/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restaurantId: activeRestaurant.id, action: "scan_alerts" }),
    });
    const json = await res.json();
    if (res.ok) {
      setNotice(`Evaluated inventory: generated ${json.created} notification alert(s).`);
    }
  }

  async function handleExplainRisk() {
    if (!activeRestaurant) return;
    setExplaining(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: activeRestaurant.id, action: "explain_risk" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Unable to analyze inventory risk");
      setRiskAnalysis(json.explanation);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gemini risk analysis failed");
    } finally {
      setExplaining(false);
    }
  }

  return (
    <div className="space-y-6">
      {notice && (
        <div className="rounded-xl border border-[#2ecc71]/35 bg-[#2ecc71]/12 p-3 text-xs text-[#86efac]">
          {notice}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-4 h-fit">
          <CardHeader>
            <CardTitle>Record Stock Adjustment</CardTitle>
            <CardDescription>
              Updates stock atomically with full transaction ledger & audit log
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAdjust} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Ingredient
                </label>
                <Select
                  data-tour="inventory.ingredient"
                  value={ingredientId}
                  onChange={(e) => setIngredientId(e.target.value)}
                >
                  {rows.map((r) => (
                    <option key={r.ingredient.id} value={r.ingredient.id}>
                      {r.ingredient.name} ({r.quantity_on_hand} {r.ingredient.unit})
                    </option>
                  ))}
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    New On-Hand Qty
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    data-tour="inventory.newQuantity"
                    value={newQuantity}
                    onChange={(e) => setNewQuantity(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Reason
                  </label>
                  <Select data-tour="inventory.reason" value={reason} onChange={(e) => setReason(e.target.value)}>
                    <option value="received_stock">Received Stock</option>
                    <option value="recount">Physical Recount</option>
                    <option value="spoilage">Spoilage</option>
                    <option value="prep_correction">Prep Correction</option>
                    <option value="damage">Damage</option>
                  </Select>
                </div>
              </div>
              <Input
                placeholder="Notes (invoice #, storage bin...)"
                data-tour="inventory.notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
              <Button type="submit" disabled={saving || rows.length === 0} className="w-full" data-tour="inventory.submit">
                {saving ? "Updating..." : "Apply Stock Adjustment"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-8">
          <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Smart Inventory Prediction & Replenishment</CardTitle>
              <CardDescription>
                {horizonDays
                  ? `Usage projections derived from your latest ${horizonDays}-day XGBoost demand forecast`
                  : "Run a demand forecast to compute predicted ingredient usage & days remaining"}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={handleScanAlerts}>
                <BellRing className="h-3.5 w-3.5 text-amber-600" />
                Scan Alerts
              </Button>
              <Button size="sm" onClick={handleExplainRisk} disabled={explaining}>
                {explaining ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                Explain Stock Risk
              </Button>
              <Button variant="outline" size="sm" onClick={loadData}>
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <LoadingState />
            ) : error ? (
              <ErrorState message={error} onRetry={loadData} />
            ) : rows.length === 0 ? (
              <EmptyState
                icon={Boxes}
                title="No inventory records"
                description="Add ingredients first to track live stock and replenishment quantities."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-xs text-slate-400">
                      <th className="py-2 pr-3">Ingredient</th>
                      <th className="py-2 pr-3">On Hand / Incoming</th>
                      <th className="py-2 pr-3">Expected Usage</th>
                      <th className="py-2 pr-3">Days Left</th>
                      <th className="py-2 pr-3">Suggested Order</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {rows.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-white">{r.ingredient.name}</div>
                          {r.expiryDays !== null && r.expiryDays <= 5 && (
                            <div className="text-[11px] text-amber-400">
                              Expires in {r.expiryDays}d ({r.nearest_expiry_date})
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 tabular-nums">
                          <div>
                            {formatNumber(r.quantity_on_hand, 2)} {r.ingredient.unit}
                          </div>
                          {r.incoming_order_quantity > 0 && (
                            <div className="text-[11px] text-[#2ecc71]">
                              +{formatNumber(r.incoming_order_quantity, 2)} incoming
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 tabular-nums">
                          {formatNumber(r.prediction.expectedUsage, 2)} {r.ingredient.unit}
                        </td>
                        <td className="py-2.5 pr-3 tabular-nums">
                          {r.prediction.daysRemaining !== null
                            ? `${r.prediction.daysRemaining}d`
                            : "—"}
                        </td>
                        <td className="py-2.5 pr-3 tabular-nums font-semibold text-[#86efac]">
                          {r.prediction.suggestedReplenishment > 0
                            ? `${formatNumber(r.prediction.suggestedReplenishment, 2)} ${r.ingredient.unit} (${formatCurrency(r.prediction.estimatedOrderCost, activeRestaurant?.currency)})`
                            : "0"}
                        </td>
                        <td className="py-2.5 pr-3">
                          <Badge
                            variant={
                              r.prediction.status === "critical"
                                ? "danger"
                                : r.prediction.status === "low"
                                  ? "warning"
                                  : r.prediction.status === "overstocked"
                                    ? "secondary"
                                    : "success"
                            }
                          >
                            {r.prediction.status}
                          </Badge>
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setMetaRow(r);
                              setIncomingQty(String(r.incoming_order_quantity || 0));
                              setExpiryDate(r.nearest_expiry_date || "");
                            }}
                            className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
                            title="Edit incoming PO & expiry date"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {riskAnalysis && (
        <Card className="border-[#2ecc71]/35 bg-[#102218]/60">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-white">
              <Sparkles className="h-4 w-4 text-[#2ecc71]" />
              Gemini Inventory Risk & Menu Dependency Analysis
            </CardTitle>
            <CardDescription>{riskAnalysis.summary}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-2">
            {riskAnalysis.atRiskItems.map((item, idx) => (
              <div key={idx} className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5 text-xs space-y-1.5">
                <div className="font-semibold text-white">{item.ingredientName}</div>
                <p className="text-slate-300">{item.whyAtRisk}</p>
                <div className="text-slate-200">
                  <strong>Dependent dishes:</strong>{" "}
                  {item.dependentDishes.length > 0 ? item.dependentDishes.join(", ") : "General"}
                </div>
                <div className="text-amber-300">
                  <strong>Operational impact:</strong> {item.operationalImpact}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Recent Inventory Transactions</CardTitle>
        </CardHeader>
        <CardContent>
          {transactions.length === 0 ? (
            <p className="text-xs text-slate-400">No inventory movements recorded yet.</p>
          ) : (
            <div className="divide-y divide-white/10">
              {transactions.slice(0, 12).map((tx) => (
                <div key={tx.id} className="flex items-center justify-between py-2 text-xs">
                  <div>
                    <span className="font-medium text-white">
                      {tx.ingredients?.name || "Ingredient"}
                    </span>{" "}
                    <Badge variant="outline" className="ml-1">
                      {tx.transaction_type}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-4 tabular-nums">
                    <span
                      className={
                        tx.quantity_delta >= 0 ? "text-[#2ecc71] font-medium" : "text-red-400"
                      }
                    >
                      {tx.quantity_delta >= 0 ? "+" : ""}
                      {tx.quantity_delta} {tx.ingredients?.unit}
                    </span>
                    <span className="text-slate-400">{formatDateTime(tx.created_at)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {metaRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <Card className="w-full max-w-sm">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Update {metaRow.ingredient.name}</CardTitle>
              <Button variant="ghost" size="icon" onClick={() => setMetaRow(null)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveMeta} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Incoming Order Quantity ({metaRow.ingredient.unit})
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={incomingQty}
                    onChange={(e) => setIncomingQty(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Nearest Expiry Date
                  </label>
                  <Input
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setMetaRow(null)}>
                    Cancel
                  </Button>
                  <Button type="submit">Save</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

export default function InventoryPage() {
  return (
    <AppShell
      title="Smart Inventory Prediction"
      subtitle="Forecast-driven stock depletion, expiry risk alerts, and replenishment math"
    >
      <InventoryContent />
    </AppShell>
  );
}
