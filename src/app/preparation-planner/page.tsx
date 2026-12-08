"use client";

import * as React from "react";
import { CheckCircle2, ClipboardCheck, Loader2, Sparkles } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { useRestaurant } from "@/components/layout/RestaurantContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-views";
import { useRestaurantRealtime } from "@/lib/hooks/useRestaurantRealtime";

interface PrepPlanItem {
  id: string;
  menu_item_id: string;
  predicted_demand_servings: number;
  recommended_prep_servings: number;
  approved_prep_servings: number | null;
  actual_prepared_servings: number | null;
  actual_served_servings: number | null;
  expected_leftover_risk: "low" | "medium" | "high";
  is_checked: boolean;
  menu_items?: { id: string; name: string };
}

interface PrepPlan {
  id: string;
  plan_date: string;
  meal_period: string;
  status: string;
  optimization_notes: string | null;
  preparation_plan_items: PrepPlanItem[];
}

function PrepPlannerContent() {
  const { activeRestaurant } = useRestaurant();
  const [plans, setPlans] = React.useState<PrepPlan[]>([]);
  const [ingredientReqs, setIngredientReqs] = React.useState<
    Array<{
      ingredient_id: string;
      ingredient_name: string;
      unit: string;
      required_quantity: number;
      available_quantity: number;
      shortfall: number;
    }>
  >([]);
  const [planDate, setPlanDate] = React.useState(() =>
    new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
  );
  const [mealPeriod, setMealPeriod] = React.useState("all_day");
  const [loading, setLoading] = React.useState(true);
  const [generating, setGenerating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    if (!activeRestaurant) return;
    setError(null);
    try {
      const res = await fetch(
        `/api/v1/preparation-planner?restaurantId=${activeRestaurant.id}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load preparation plans");
      setPlans(json.plans || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error loading prep planner");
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

  useRestaurantRealtime(activeRestaurant?.id, ["preparation_plans"], loadData);

  async function handleGenerate() {
    if (!activeRestaurant) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/preparation-planner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurantId: activeRestaurant.id,
          action: "generate",
          planDate,
          mealPeriod,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to optimize prep plan");
      setIngredientReqs(json.ingredientRequirements || []);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Prep optimization failed");
    } finally {
      setGenerating(false);
    }
  }

  async function handleApprove(planId: string) {
    if (!activeRestaurant) return;
    const res = await fetch("/api/v1/preparation-planner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        restaurantId: activeRestaurant.id,
        action: "approve",
        planId,
      }),
    });
    if (res.ok) await loadData();
  }

  async function handleToggle(itemId: string, checked: boolean) {
    if (!activeRestaurant) return;
    await fetch("/api/v1/preparation-planner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        restaurantId: activeRestaurant.id,
        action: "toggle_item",
        itemId,
        isChecked: checked,
      }),
    });
    await loadData();
  }

  async function handleActualUpdate(
    itemId: string,
    field: "approvedPrepServings" | "actualPreparedServings" | "actualServedServings",
    value: number
  ) {
    if (!activeRestaurant || Number.isNaN(value) || value < 0) return;
    await fetch("/api/v1/preparation-planner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        restaurantId: activeRestaurant.id,
        action: "update_actual",
        itemId,
        [field]: Math.round(value),
      }),
    });
    await loadData();
  }

  const activePlan = plans[0] || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="date"
            data-tour="prep.date"
            value={planDate}
            onChange={(e) => setPlanDate(e.target.value)}
            className="w-44"
          />
          <Select
            data-tour="prep.meal"
            value={mealPeriod}
            onChange={(e) => setMealPeriod(e.target.value)}
            className="w-36"
          >
            <option value="all_day">All Day</option>
            <option value="lunch">Lunch</option>
            <option value="dinner">Dinner</option>
            <option value="breakfast">Breakfast</option>
          </Select>
          <Button onClick={handleGenerate} disabled={generating} data-tour="prep.submit">
            {generating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Optimizing Prep...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Generate Optimized Prep Plan
              </>
            )}
          </Button>
        </div>

        {activePlan && activePlan.status !== "approved" && (
          <Button variant="emerald" onClick={() => handleApprove(activePlan.id)}>
            <CheckCircle2 className="h-4 w-4" />
            Approve Plan for Kitchen
          </Button>
        )}
      </div>

      {error && <ErrorState message={error} onRetry={loadData} />}

      {loading ? (
        <LoadingState />
      ) : !activePlan ? (
        <EmptyState
          icon={ClipboardCheck}
          title="No preparation plans yet"
          description="Select tomorrow's date and click 'Generate Optimized Prep Plan' to compute stock-safe batch servings."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-8">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>
                  Prep Checklist for {activePlan.plan_date} ({activePlan.meal_period.replace("_", " ")})
                </CardTitle>
                <CardDescription>{activePlan.optimization_notes}</CardDescription>
              </div>
              <Badge variant={activePlan.status === "approved" ? "success" : "warning"}>
                {activePlan.status.replace("_", " ")}
              </Badge>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-xs text-slate-400">
                      <th className="py-2 pr-2">Done</th>
                      <th className="py-2 pr-3">Menu Item</th>
                      <th className="py-2 pr-3">Predicted</th>
                      <th className="py-2 pr-3">Recommended</th>
                      <th className="py-2 pr-3">Actual Prep</th>
                      <th className="py-2 pr-3">Actual Served</th>
                      <th className="py-2">Risk</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {(activePlan.preparation_plan_items || []).map((item) => (
                      <tr key={item.id}>
                        <td className="py-2.5 pr-2">
                          <input
                            type="checkbox"
                            checked={item.is_checked}
                            onChange={(e) => handleToggle(item.id, e.target.checked)}
                            className="h-4 w-4 accent-[#2ecc71] cursor-pointer"
                          />
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-white">
                          {item.menu_items?.name || "Dish"}
                        </td>
                        <td className="py-2.5 pr-3 tabular-nums text-xs text-slate-300">
                          {Math.round(item.predicted_demand_servings)}
                        </td>
                        <td className="py-2.5 pr-3 font-bold text-[#2ecc71] tabular-nums">
                          {item.recommended_prep_servings}
                        </td>
                        <td className="py-2.5 pr-3">
                          <Input
                            type="number"
                            min="0"
                            defaultValue={item.actual_prepared_servings ?? ""}
                            placeholder="—"
                            onBlur={(e) => {
                              if (e.target.value !== "") {
                                handleActualUpdate(
                                  item.id,
                                  "actualPreparedServings",
                                  Number(e.target.value)
                                );
                              }
                            }}
                            className="h-7 w-20 text-xs tabular-nums"
                          />
                        </td>
                        <td className="py-2.5 pr-3">
                          <Input
                            type="number"
                            min="0"
                            defaultValue={item.actual_served_servings ?? ""}
                            placeholder="—"
                            onBlur={(e) => {
                              if (e.target.value !== "") {
                                handleActualUpdate(
                                  item.id,
                                  "actualServedServings",
                                  Number(e.target.value)
                                );
                              }
                            }}
                            className="h-7 w-20 text-xs tabular-nums"
                          />
                        </td>
                        <td className="py-2.5">
                          <Badge
                            variant={
                              item.expected_leftover_risk === "high"
                                ? "danger"
                                : item.expected_leftover_risk === "medium"
                                  ? "warning"
                                  : "success"
                            }
                          >
                            {item.expected_leftover_risk}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-4 h-fit">
            <CardHeader>
              <CardTitle>Ingredient Requirements</CardTitle>
              <CardDescription>Computed from active dish recipes</CardDescription>
            </CardHeader>
            <CardContent>
              {ingredientReqs.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Generate or refresh a plan to view live ingredient shortfalls against stock.
                </p>
              ) : (
                <div className="divide-y divide-white/10">
                  {ingredientReqs.map((req) => (
                    <div key={req.ingredient_id} className="py-2.5 text-xs flex justify-between">
                      <div>
                        <div className="font-medium text-white">{req.ingredient_name}</div>
                        <div className="text-slate-400">
                          On hand: {req.available_quantity} {req.unit}
                        </div>
                      </div>
                      <div className="text-right tabular-nums">
                        <div className="font-semibold text-white">
                          Need: {req.required_quantity} {req.unit}
                        </div>
                        {req.shortfall > 0 && (
                          <div className="text-red-400 font-medium">
                            Shortfall: {req.shortfall} {req.unit}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

export default function PreparationPlannerPage() {
  return (
    <AppShell
      title="Smart Food Preparation Planner"
      subtitle="SciPy-optimized batch quantities constrained by available inventory and actual-vs-predicted tracking"
    >
      <PrepPlannerContent />
    </AppShell>
  );
}
