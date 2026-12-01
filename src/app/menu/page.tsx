"use client";

import * as React from "react";
import { Plus, UtensilsCrossed } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { useRestaurant } from "@/components/layout/RestaurantContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-views";
import { formatCurrency } from "@/lib/utils";

interface MenuItemRow {
  id: string;
  name: string;
  selling_price: number;
  costPerServing: number;
  marginPct: number;
  standard_servings_per_batch: number;
  menu_categories?: { name: string } | null;
}

function MenuContent() {
  const { activeRestaurant } = useRestaurant();
  const [items, setItems] = React.useState<MenuItemRow[]>([]);
  const [ingredients, setIngredients] = React.useState<Array<{ id: string; name: string; unit: string }>>([]);
  const [recentMeals, setRecentMeals] = React.useState<
    Array<{ id: string; service_date: string; quantity_prepared: number; quantity_sold: number; revenue_total: number; menu_items?: { name: string } }>
  >([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Add menu item form
  const [name, setName] = React.useState("");
  const [price, setPrice] = React.useState("14.00");
  const [recIngId, setRecIngId] = React.useState("");
  const [recQty, setRecQty] = React.useState("0.15");

  // Log daily meal service form
  const [mealMenuId, setMealMenuId] = React.useState("");
  const [serviceDate, setServiceDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [qtyPrepared, setQtyPrepared] = React.useState("50");
  const [qtySold, setQtySold] = React.useState("46");

  const loadData = React.useCallback(async () => {
    if (!activeRestaurant) return;
    setLoading(true);
    try {
      const [mRes, iRes] = await Promise.all([
        fetch(`/api/v1/menu?restaurantId=${activeRestaurant.id}`, { cache: "no-store" }),
        fetch(`/api/v1/ingredients?restaurantId=${activeRestaurant.id}`, { cache: "no-store" }),
      ]);
      const [mJson, iJson] = await Promise.all([mRes.json(), iRes.json()]);
      if (!mRes.ok) throw new Error(mJson.error || "Failed to load menu");
      setItems(mJson.items || []);
      setRecentMeals(mJson.recentMeals || []);
      setIngredients(iJson.ingredients || []);
      if (mJson.items?.[0] && !mealMenuId) {
        setMealMenuId(mJson.items[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error loading menu");
    } finally {
      setLoading(false);
    }
  }, [activeRestaurant, mealMenuId]);

  React.useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRestaurant?.id]);

  async function handleAddMenuItem(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRestaurant) return;
    const ingObj = ingredients.find((i) => i.id === recIngId);
    const res = await fetch("/api/v1/menu", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        restaurantId: activeRestaurant.id,
        kind: "menu_item",
        name,
        sellingPrice: Number(price),
        ingredients: ingObj
          ? [
              {
                ingredientId: ingObj.id,
                quantityPerServing: Number(recQty),
                unit: ingObj.unit,
                prepLossFactor: 0.05,
              },
            ]
          : [],
      }),
    });
    if (res.ok) {
      setName("");
      await loadData();
    }
  }

  async function handleLogMealService(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRestaurant || !mealMenuId) return;
    const res = await fetch("/api/v1/menu", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        restaurantId: activeRestaurant.id,
        kind: "meal_record",
        menuItemId: mealMenuId,
        serviceDate,
        quantityPrepared: Number(qtyPrepared),
        quantitySold: Number(qtySold),
      }),
    });
    if (res.ok) {
      await loadData();
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Add Menu Item & Recipe Link</CardTitle>
            <CardDescription>Define selling prices and bill-of-materials cost</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAddMenuItem} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Input
                  required
                  placeholder="Dish name (e.g. Chicken Biryani)"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <Input
                  type="number"
                  step="0.01"
                  required
                  placeholder="Selling price"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Select value={recIngId} onChange={(e) => setRecIngId(e.target.value)}>
                  <option value="">Primary ingredient (optional)</option>
                  {ingredients.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.unit})
                    </option>
                  ))}
                </Select>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="Qty per serving"
                  value={recQty}
                  onChange={(e) => setRecQty(e.target.value)}
                />
              </div>
              <Button type="submit" size="sm">
                <Plus className="h-4 w-4" />
                Save Menu Item
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Log Daily Meal Service</CardTitle>
            <CardDescription>
              Feeds actual demand vs prepared counts into XGBoost forecasting
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleLogMealService} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Select
                  required
                  value={mealMenuId}
                  onChange={(e) => setMealMenuId(e.target.value)}
                >
                  <option value="">Select dish...</option>
                  {items.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </Select>
                <Input
                  type="date"
                  required
                  value={serviceDate}
                  onChange={(e) => setServiceDate(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Prepared</label>
                  <Input
                    type="number"
                    min="0"
                    required
                    value={qtyPrepared}
                    onChange={(e) => setQtyPrepared(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Sold / Served</label>
                  <Input
                    type="number"
                    min="0"
                    required
                    value={qtySold}
                    onChange={(e) => setQtySold(e.target.value)}
                  />
                </div>
              </div>
              <Button type="submit" variant="emerald" size="sm">
                <Plus className="h-4 w-4" />
                Record Service Counts
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={UtensilsCrossed}
          title="No menu items configured"
          description="Add your dishes above or load starter kitchen data from the header."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle>Active Menu & Recipe Unit Economics</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#e2e8e4] text-xs text-slate-500">
                    <th className="py-2 pr-3">Dish</th>
                    <th className="py-2 pr-3">Price</th>
                    <th className="py-2 pr-3">Recipe Cost</th>
                    <th className="py-2">Gross Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef2ef]">
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">{item.name}</td>
                      <td className="py-2.5 pr-3 tabular-nums">
                        {formatCurrency(item.selling_price, activeRestaurant?.currency)}
                      </td>
                      <td className="py-2.5 pr-3 tabular-nums">
                        {formatCurrency(item.costPerServing, activeRestaurant?.currency)}
                      </td>
                      <td className="py-2.5">
                        <Badge variant={item.marginPct >= 65 ? "success" : "warning"}>
                          {item.marginPct}%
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
              <CardTitle>Recent Daily Meal Logs</CardTitle>
            </CardHeader>
            <CardContent className="max-h-80 overflow-y-auto divide-y divide-[#eef2ef]">
              {recentMeals.slice(0, 15).map((m) => (
                <div key={m.id} className="flex items-center justify-between py-2 text-xs">
                  <div>
                    <div className="font-medium text-slate-900">{m.menu_items?.name}</div>
                    <div className="text-slate-500">{m.service_date}</div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div>
                      Sold {m.quantity_sold} / Prep {m.quantity_prepared}
                    </div>
                    <div className="text-emerald-700 font-medium">
                      {formatCurrency(m.revenue_total, activeRestaurant?.currency)}
                    </div>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

export default function MenuPage() {
  return (
    <AppShell
      title="Menu Management"
      subtitle="Manage dishes, recipe cost per serving, and daily meal service logs"
    >
      <MenuContent />
    </AppShell>
  );
}
