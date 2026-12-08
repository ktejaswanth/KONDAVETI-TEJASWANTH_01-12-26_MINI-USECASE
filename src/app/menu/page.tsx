"use client";

import * as React from "react";
import { useDataChangedRefresh } from "@/lib/hooks/useRestaurantRealtime";
import { Pencil, Plus, Trash2, UtensilsCrossed, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { useRestaurant } from "@/components/layout/RestaurantContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-views";
import { formatCurrency } from "@/lib/utils";

interface RecipeRow {
  ingredient_id: string;
  quantity_per_serving: number;
  unit: string;
  prep_loss_factor: number;
  ingredients?: { id: string; name: string };
}

interface MenuItemRow {
  id: string;
  name: string;
  category_id: string | null;
  selling_price: number;
  costPerServing: number;
  marginPct: number;
  standard_servings_per_batch: number;
  menu_categories?: { id: string; name: string } | null;
  menu_item_ingredients?: RecipeRow[];
}

function MenuContent() {
  const { activeRestaurant } = useRestaurant();
  const [items, setItems] = React.useState<MenuItemRow[]>([]);
  const [categories, setCategories] = React.useState<Array<{ id: string; name: string }>>([]);
  const [ingredients, setIngredients] = React.useState<
    Array<{ id: string; name: string; unit: string }>
  >([]);
  const [recentMeals, setRecentMeals] = React.useState<
    Array<{
      id: string;
      service_date: string;
      quantity_prepared: number;
      quantity_sold: number;
      revenue_total: number;
      menu_items?: { name: string };
    }>
  >([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Add menu item form
  const [name, setName] = React.useState("");
  const [price, setPrice] = React.useState("14.00");
  const [categoryId, setCategoryId] = React.useState("");
  const [recIngId, setRecIngId] = React.useState("");
  const [recQty, setRecQty] = React.useState("0.15");
  const [newCatName, setNewCatName] = React.useState("");

  // Log daily meal service form
  const [mealMenuId, setMealMenuId] = React.useState("");
  const [serviceDate, setServiceDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [qtyPrepared, setQtyPrepared] = React.useState("50");
  const [qtySold, setQtySold] = React.useState("46");

  // Edit & delete state
  const [editingItem, setEditingItem] = React.useState<MenuItemRow | null>(null);
  const [editName, setEditName] = React.useState("");
  const [editPrice, setEditPrice] = React.useState("");
  const [editRecipe, setEditRecipe] = React.useState<
    Array<{ ingredientId: string; quantityPerServing: number; unit: string; prepLossFactor: number }>
  >([]);
  const [deleteTarget, setDeleteTarget] = React.useState<MenuItemRow | null>(null);

  const loadData = React.useCallback(async () => {
    if (!activeRestaurant) return;
    setError(null);
    try {
      const [mRes, iRes] = await Promise.all([
        fetch(`/api/v1/menu?restaurantId=${activeRestaurant.id}`, { cache: "no-store" }),
        fetch(`/api/v1/ingredients?restaurantId=${activeRestaurant.id}`, {
          cache: "no-store",
        }),
      ]);
      const [mJson, iJson] = await Promise.all([mRes.json(), iRes.json()]);
      if (!mRes.ok) throw new Error(mJson.error || "Failed to load menu");
      setItems(mJson.items || []);
      setCategories(mJson.categories || []);
      setRecentMeals(mJson.recentMeals || []);
      setIngredients(iJson.ingredients || []);
      if (mJson.items?.[0]) {
        setMealMenuId((prev) => prev || mJson.items[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error loading menu");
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

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRestaurant || !newCatName.trim()) return;
    const res = await fetch("/api/v1/menu", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        restaurantId: activeRestaurant.id,
        kind: "category",
        name: newCatName.trim(),
      }),
    });
    if (res.ok) {
      setNewCatName("");
      await loadData();
    }
  }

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
        categoryId: categoryId || null,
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

  function openEdit(item: MenuItemRow) {
    setEditingItem(item);
    setEditName(item.name);
    setEditPrice(String(item.selling_price));
    setEditRecipe(
      (item.menu_item_ingredients || []).map((r) => ({
        ingredientId: r.ingredient_id,
        quantityPerServing: Number(r.quantity_per_serving),
        unit: r.unit,
        prepLossFactor: Number(r.prep_loss_factor || 0),
      }))
    );
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRestaurant || !editingItem) return;
    const res = await fetch("/api/v1/menu", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        restaurantId: activeRestaurant.id,
        id: editingItem.id,
        name: editName,
        sellingPrice: Number(editPrice),
        ingredients: editRecipe.filter((r) => r.ingredientId),
      }),
    });
    if (res.ok) {
      setEditingItem(null);
      await loadData();
    }
  }

  async function confirmDelete() {
    if (!activeRestaurant || !deleteTarget) return;
    const res = await fetch(
      `/api/v1/menu?id=${deleteTarget.id}&restaurantId=${activeRestaurant.id}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      setError(json.error || "Unable to delete menu item");
    }
    setDeleteTarget(null);
    await loadData();
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Add Menu Item & Category</CardTitle>
            <CardDescription>Define selling prices and bill-of-materials cost</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleAddCategory} className="flex gap-2">
              <Input
                placeholder="New category (e.g. Appetizers)"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
              />
              <Button type="submit" variant="outline" size="sm">
                Add Category
              </Button>
            </form>

            <form onSubmit={handleAddMenuItem} className="space-y-3 border-t border-white/10 pt-3">
              <div className="grid grid-cols-3 gap-2">
                <Input
                  required
                  placeholder="Dish name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  <option value="">Category (opt.)</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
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
                  data-tour="menu.dish"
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
                  data-tour="menu.date"
                  value={serviceDate}
                  onChange={(e) => setServiceDate(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Prepared</label>
                  <Input
                    type="number"
                    min="0"
                    required
                    data-tour="menu.prepared"
                    value={qtyPrepared}
                    onChange={(e) => setQtyPrepared(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Sold / Served</label>
                  <Input
                    type="number"
                    min="0"
                    required
                    data-tour="menu.sold"
                    value={qtySold}
                    onChange={(e) => setQtySold(e.target.value)}
                  />
                </div>
              </div>
              <Button type="submit" variant="emerald" size="sm" data-tour="menu.submit">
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
                  <tr className="border-b border-white/10 text-xs text-slate-400">
                    <th className="py-2 pr-3">Dish</th>
                    <th className="py-2 pr-3">Price</th>
                    <th className="py-2 pr-3">Recipe Cost</th>
                    <th className="py-2 pr-3">Gross Margin</th>
                    <th className="py-2"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-white">{item.name}</div>
                        <div className="text-[11px] text-slate-400">
                          {item.menu_categories?.name || "Uncategorized"} •{" "}
                          {item.menu_item_ingredients?.length || 0} ingredients
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 tabular-nums">
                        {formatCurrency(item.selling_price, activeRestaurant?.currency)}
                      </td>
                      <td className="py-2.5 pr-3 tabular-nums">
                        {formatCurrency(item.costPerServing, activeRestaurant?.currency)}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge variant={item.marginPct >= 65 ? "success" : "warning"}>
                          {item.marginPct}%
                        </Badge>
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
                            title="Edit menu item & recipe"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="rounded p-1 text-slate-400 hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
                            title="Remove menu item"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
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
            <CardContent className="max-h-80 overflow-y-auto divide-y divide-white/10">
              {recentMeals.slice(0, 15).map((m) => (
                <div key={m.id} className="flex items-center justify-between py-2 text-xs">
                  <div>
                    <div className="font-medium text-white">{m.menu_items?.name}</div>
                    <div className="text-slate-400">{m.service_date}</div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div>
                      Sold {m.quantity_sold} / Prep {m.quantity_prepared}
                    </div>
                    <div className="text-[#2ecc71] font-medium">
                      {formatCurrency(m.revenue_total, activeRestaurant?.currency)}
                    </div>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Edit Menu Item & Multi-Ingredient Recipe Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <Card className="w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Edit Dish & Recipe</CardTitle>
              <Button variant="ghost" size="icon" onClick={() => setEditingItem(null)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveEdit} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">Name</label>
                    <Input
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">Price</label>
                    <Input
                      type="number"
                      step="0.01"
                      required
                      value={editPrice}
                      onChange={(e) => setEditPrice(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-300">
                      Recipe Ingredients (per serving)
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const first = ingredients[0];
                        if (!first) return;
                        setEditRecipe((prev) => [
                          ...prev,
                          {
                            ingredientId: first.id,
                            quantityPerServing: 0.1,
                            unit: first.unit,
                            prepLossFactor: 0.05,
                          },
                        ]);
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Ingredient
                    </Button>
                  </div>

                  {editRecipe.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <Select
                        className="col-span-6 text-xs"
                        value={row.ingredientId}
                        onChange={(e) => {
                          const ing = ingredients.find((i) => i.id === e.target.value);
                          setEditRecipe((prev) =>
                            prev.map((r, i) =>
                              i === idx
                                ? { ...r, ingredientId: e.target.value, unit: ing?.unit || r.unit }
                                : r
                            )
                          );
                        }}
                      >
                        {ingredients.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name} ({i.unit})
                          </option>
                        ))}
                      </Select>
                      <Input
                        type="number"
                        step="0.01"
                        className="col-span-4 text-xs"
                        value={row.quantityPerServing}
                        onChange={(e) =>
                          setEditRecipe((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, quantityPerServing: Number(e.target.value) } : r
                            )
                          )
                        }
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEditRecipe((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="col-span-2 flex justify-center text-red-500 hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setEditingItem(null)}>
                    Cancel
                  </Button>
                  <Button type="submit">Save Dish</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <Card className="w-full max-w-sm">
            <CardHeader>
              <CardTitle>Archive Menu Item?</CardTitle>
              <CardDescription>
                Remove &ldquo;{deleteTarget.name}&rdquo; from active menu listings.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={confirmDelete}>
                Archive
              </Button>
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
      subtitle="Manage dishes, categories, multi-ingredient recipes, and daily meal service logs"
    >
      <MenuContent />
    </AppShell>
  );
}
