"use client";

import * as React from "react";
import { useDataChangedRefresh } from "@/lib/hooks/useRestaurantRealtime";
import { Carrot, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { useRestaurant } from "@/components/layout/RestaurantContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-views";
import { formatCurrency } from "@/lib/utils";

interface IngredientRow {
  id: string;
  name: string;
  category: string;
  unit: string;
  unit_cost: number;
  par_level: number;
  safety_stock: number;
  shelf_life_days: number | null;
  storage_type: string;
  inventory?: Array<{ quantity_on_hand: number }>;
}

function IngredientsContent() {
  const { activeRestaurant } = useRestaurant();
  const [rows, setRows] = React.useState<IngredientRow[]>([]);
  const [search, setSearch] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [name, setName] = React.useState("");
  const [unit, setUnit] = React.useState("kg");
  const [unitCost, setUnitCost] = React.useState("4.50");
  const [safetyStock, setSafetyStock] = React.useState("10");
  const [initialQty, setInitialQty] = React.useState("25");
  const [storageType, setStorageType] = React.useState("chilled");

  const [editing, setEditing] = React.useState<IngredientRow | null>(null);
  const [editCost, setEditCost] = React.useState("");
  const [editSafety, setEditSafety] = React.useState("");
  const [editStorage, setEditStorage] = React.useState("chilled");
  const [deleteTarget, setDeleteTarget] = React.useState<IngredientRow | null>(null);

  const loadData = React.useCallback(async () => {
    if (!activeRestaurant) return;
    setError(null);
    try {
      const res = await fetch(`/api/v1/ingredients?restaurantId=${activeRestaurant.id}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load ingredients");
      setRows(json.ingredients || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error loading ingredients");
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

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRestaurant) return;
    const res = await fetch("/api/v1/ingredients", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        restaurantId: activeRestaurant.id,
        name,
        unit,
        unitCost: Number(unitCost),
        safetyStock: Number(safetyStock),
        initialQuantity: Number(initialQty),
        storageType,
      }),
    });
    if (res.ok) {
      setName("");
      await loadData();
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRestaurant || !editing) return;
    const res = await fetch("/api/v1/ingredients", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        restaurantId: activeRestaurant.id,
        id: editing.id,
        unitCost: Number(editCost),
        safetyStock: Number(editSafety),
        storageType: editStorage,
      }),
    });
    if (res.ok) {
      setEditing(null);
      await loadData();
    }
  }

  async function confirmDelete() {
    if (!activeRestaurant || !deleteTarget) return;
    const res = await fetch(
      `/api/v1/ingredients?id=${deleteTarget.id}&restaurantId=${activeRestaurant.id}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      setError(json.error || "Unable to archive ingredient");
    }
    setDeleteTarget(null);
    await loadData();
  }

  const filtered = rows.filter((r) =>
    r.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <Card className="lg:col-span-4 h-fit">
        <CardHeader>
          <CardTitle>Add Ingredient</CardTitle>
          <CardDescription>Configure unit cost, safety stock, and storage</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="space-y-3">
            <Input
              required
              placeholder="Ingredient name (e.g. Basmati Rice)"
              data-tour="ingredients.name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <div className="grid grid-cols-2 gap-3">
              <Select data-tour="ingredients.unit" value={unit} onChange={(e) => setUnit(e.target.value)}>
                <option value="kg">kg</option>
                <option value="g">g</option>
                <option value="l">l</option>
                <option value="ml">ml</option>
                <option value="pcs">pcs</option>
              </Select>
              <Select data-tour="ingredients.storage" value={storageType} onChange={(e) => setStorageType(e.target.value)}>
                <option value="chilled">Chilled</option>
                <option value="dry">Dry</option>
                <option value="frozen">Frozen</option>
                <option value="ambient">Ambient</option>
              </Select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Unit Cost</label>
                <Input
                  type="number"
                  step="0.01"
                  data-tour="ingredients.unitCost"
                  value={unitCost}
                  onChange={(e) => setUnitCost(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Safety Stock</label>
                <Input
                  type="number"
                  step="0.1"
                  data-tour="ingredients.safetyStock"
                  value={safetyStock}
                  onChange={(e) => setSafetyStock(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Initial Qty</label>
                <Input
                  type="number"
                  step="0.1"
                  data-tour="ingredients.initialQty"
                  value={initialQty}
                  onChange={(e) => setInitialQty(e.target.value)}
                />
              </div>
            </div>
            <Button type="submit" className="w-full" data-tour="ingredients.submit">
              <Plus className="h-4 w-4" />
              Add Ingredient
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="lg:col-span-8">
        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={loadData} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Carrot}
            title="No ingredients added"
            description="Create your kitchen ingredient catalog to power recipe costing and inventory forecasting."
          />
        ) : (
          <Card>
            <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
              <CardTitle>Ingredient Catalog ({filtered.length})</CardTitle>
              <div className="relative w-56">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <Input
                  placeholder="Search ingredients..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-8 h-8 text-xs"
                />
              </div>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-xs text-slate-400">
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Storage</th>
                    <th className="py-2 pr-3">Unit Cost</th>
                    <th className="py-2 pr-3">Safety Stock</th>
                    <th className="py-2 pr-3">On Hand</th>
                    <th className="py-2"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {filtered.map((ing) => (
                    <tr key={ing.id}>
                      <td className="py-2.5 pr-3 font-medium text-white">{ing.name}</td>
                      <td className="py-2.5 pr-3">
                        <Badge variant="secondary">{ing.storage_type}</Badge>
                      </td>
                      <td className="py-2.5 pr-3 tabular-nums">
                        {formatCurrency(ing.unit_cost, activeRestaurant?.currency)} / {ing.unit}
                      </td>
                      <td className="py-2.5 pr-3 tabular-nums">
                        {ing.safety_stock} {ing.unit}
                      </td>
                      <td className="py-2.5 pr-3 tabular-nums font-medium">
                        {ing.inventory?.[0]?.quantity_on_hand ?? 0} {ing.unit}
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(ing);
                              setEditCost(String(ing.unit_cost));
                              setEditSafety(String(ing.safety_stock));
                              setEditStorage(ing.storage_type);
                            }}
                            className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
                            title="Edit ingredient"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(ing)}
                            className="rounded p-1 text-slate-400 hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
                            title="Archive ingredient"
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
        )}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <Card className="w-full max-w-sm">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Edit {editing.name}</CardTitle>
              <Button variant="ghost" size="icon" onClick={() => setEditing(null)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveEdit} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Unit Cost</label>
                  <Input
                    type="number"
                    step="0.01"
                    value={editCost}
                    onChange={(e) => setEditCost(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Safety Stock</label>
                  <Input
                    type="number"
                    step="0.1"
                    value={editSafety}
                    onChange={(e) => setEditSafety(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Storage</label>
                  <Select value={editStorage} onChange={(e) => setEditStorage(e.target.value)}>
                    <option value="chilled">Chilled</option>
                    <option value="dry">Dry</option>
                    <option value="frozen">Frozen</option>
                    <option value="ambient">Ambient</option>
                  </Select>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                    Cancel
                  </Button>
                  <Button type="submit">Save</Button>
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
              <CardTitle>Archive Ingredient?</CardTitle>
              <CardDescription>
                Remove &ldquo;{deleteTarget.name}&rdquo; from active ingredients.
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

export default function IngredientsPage() {
  return (
    <AppShell
      title="Ingredients"
      subtitle="Master ingredient catalog, unit costs, storage rules, and safety stock thresholds"
    >
      <IngredientsContent />
    </AppShell>
  );
}
