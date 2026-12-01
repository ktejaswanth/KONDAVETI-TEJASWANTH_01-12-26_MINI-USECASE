"use client";

import * as React from "react";
import { Carrot, Plus } from "lucide-react";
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
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [name, setName] = React.useState("");
  const [unit, setUnit] = React.useState("kg");
  const [unitCost, setUnitCost] = React.useState("4.50");
  const [safetyStock, setSafetyStock] = React.useState("10");
  const [initialQty, setInitialQty] = React.useState("25");
  const [storageType, setStorageType] = React.useState("chilled");

  const loadData = React.useCallback(async () => {
    if (!activeRestaurant) return;
    setLoading(true);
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
    loadData();
  }, [loadData]);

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
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <div className="grid grid-cols-2 gap-3">
              <Select value={unit} onChange={(e) => setUnit(e.target.value)}>
                <option value="kg">kg</option>
                <option value="g">g</option>
                <option value="l">l</option>
                <option value="ml">ml</option>
                <option value="pcs">pcs</option>
              </Select>
              <Select value={storageType} onChange={(e) => setStorageType(e.target.value)}>
                <option value="chilled">Chilled</option>
                <option value="dry">Dry</option>
                <option value="frozen">Frozen</option>
                <option value="ambient">Ambient</option>
              </Select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[11px] text-slate-500">Unit Cost</label>
                <Input
                  type="number"
                  step="0.01"
                  value={unitCost}
                  onChange={(e) => setUnitCost(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-500">Safety Stock</label>
                <Input
                  type="number"
                  step="0.1"
                  value={safetyStock}
                  onChange={(e) => setSafetyStock(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-500">Initial Qty</label>
                <Input
                  type="number"
                  step="0.1"
                  value={initialQty}
                  onChange={(e) => setInitialQty(e.target.value)}
                />
              </div>
            </div>
            <Button type="submit" className="w-full">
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
            <CardHeader>
              <CardTitle>Ingredient Catalog ({rows.length})</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#e2e8e4] text-xs text-slate-500">
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Storage</th>
                    <th className="py-2 pr-3">Unit Cost</th>
                    <th className="py-2 pr-3">Safety Stock</th>
                    <th className="py-2">On Hand</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef2ef]">
                  {rows.map((ing) => (
                    <tr key={ing.id}>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">{ing.name}</td>
                      <td className="py-2.5 pr-3">
                        <Badge variant="secondary">{ing.storage_type}</Badge>
                      </td>
                      <td className="py-2.5 pr-3 tabular-nums">
                        {formatCurrency(ing.unit_cost, activeRestaurant?.currency)} / {ing.unit}
                      </td>
                      <td className="py-2.5 pr-3 tabular-nums">
                        {ing.safety_stock} {ing.unit}
                      </td>
                      <td className="py-2.5 tabular-nums font-medium">
                        {ing.inventory?.[0]?.quantity_on_hand ?? 0} {ing.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}
      </div>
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
