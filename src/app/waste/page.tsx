"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { useRestaurant } from "@/components/layout/RestaurantContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Input, Select, Textarea } from "@/components/ui/input";
import { ErrorState, LoadingState } from "@/components/ui/state-views";
import { useRestaurantRealtime } from "@/lib/hooks/useRestaurantRealtime";
import { formatCurrency, formatDateTime } from "@/lib/utils";

const wasteFormSchema = z.object({
  menuItemId: z.string().optional(),
  ingredientId: z.string().optional(),
  wasteCategory: z.enum([
    "plate_leftover",
    "prep_trim",
    "spoilage",
    "overproduction",
    "burnt_or_damaged",
    "expired",
  ]),
  quantityWastedKg: z.number().positive("Weight must be greater than 0"),
  estimatedCost: z.number().min(0).optional(),
  mealPeriod: z.enum(["breakfast", "lunch", "dinner", "all_day"]),
  reasonNotes: z.string().max(500).optional(),
});

type WasteFormValues = z.infer<typeof wasteFormSchema>;

interface WasteRow {
  id: string;
  menu_item_id: string | null;
  ingredient_id: string | null;
  waste_category: WasteFormValues["wasteCategory"];
  quantity_wasted_kg: number;
  estimated_cost: number;
  meal_period: WasteFormValues["mealPeriod"];
  source: string;
  reason_notes: string | null;
  recorded_at: string;
  menu_items?: { id: string; name: string } | null;
  ingredients?: { id: string; name: string } | null;
}

function WasteContent() {
  const { activeRestaurant } = useRestaurant();
  const [records, setRecords] = React.useState<WasteRow[]>([]);
  const [menuItems, setMenuItems] = React.useState<Array<{ id: string; name: string }>>([]);
  const [ingredients, setIngredients] = React.useState<
    Array<{ id: string; name: string; unit_cost: number }>
  >([]);
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const [editingRow, setEditingRow] = React.useState<WasteRow | null>(null);
  const [editKg, setEditKg] = React.useState("");
  const [editCost, setEditCost] = React.useState("");
  const [editCategory, setEditCategory] = React.useState("plate_leftover");
  const [editNotes, setEditNotes] = React.useState("");
  const [deleteTarget, setDeleteTarget] = React.useState<WasteRow | null>(null);

  const form = useForm<WasteFormValues>({
    resolver: zodResolver(wasteFormSchema),
    defaultValues: {
      wasteCategory: "plate_leftover",
      quantityWastedKg: 1.5,
      mealPeriod: "dinner",
    },
  });

  const loadData = React.useCallback(async () => {
    if (!activeRestaurant) return;
    setError(null);
    try {
      const [wRes, mRes, iRes] = await Promise.all([
        fetch(`/api/v1/waste?restaurantId=${activeRestaurant.id}&days=60`, {
          cache: "no-store",
        }),
        fetch(`/api/v1/menu?restaurantId=${activeRestaurant.id}`, { cache: "no-store" }),
        fetch(`/api/v1/ingredients?restaurantId=${activeRestaurant.id}`, {
          cache: "no-store",
        }),
      ]);
      const [wJson, mJson, iJson] = await Promise.all([
        wRes.json(),
        mRes.json(),
        iRes.json(),
      ]);
      if (!wRes.ok) throw new Error(wJson.error || "Failed to load waste records");
      setRecords(wJson.records || []);
      setMenuItems(mJson.items || []);
      setIngredients(iJson.ingredients || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error loading waste management");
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

  useRestaurantRealtime(activeRestaurant?.id, ["waste_records"], loadData);

  async function onSubmit(values: WasteFormValues) {
    if (!activeRestaurant) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/waste", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurantId: activeRestaurant.id,
          menuItemId: values.menuItemId || null,
          ingredientId: values.ingredientId || null,
          wasteCategory: values.wasteCategory,
          quantityWastedKg: values.quantityWastedKg,
          estimatedCost: values.estimatedCost,
          mealPeriod: values.mealPeriod,
          reasonNotes: values.reasonNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save waste entry");
      form.reset({
        wasteCategory: "plate_leftover",
        quantityWastedKg: 1.0,
        mealPeriod: "dinner",
        reasonNotes: "",
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSubmitting(false);
    }
  }

  function openEdit(row: WasteRow) {
    setEditingRow(row);
    setEditKg(String(row.quantity_wasted_kg));
    setEditCost(String(row.estimated_cost));
    setEditCategory(row.waste_category);
    setEditNotes(row.reason_notes || "");
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRestaurant || !editingRow) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/waste", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurantId: activeRestaurant.id,
          id: editingRow.id,
          wasteCategory: editCategory,
          quantityWastedKg: Number(editKg),
          estimatedCost: Number(editCost),
          reasonNotes: editNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update waste record");
      setEditingRow(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmDelete() {
    if (!activeRestaurant || !deleteTarget) return;
    const res = await fetch(
      `/api/v1/waste?id=${deleteTarget.id}&restaurantId=${activeRestaurant.id}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      setError(json.error || "Unable to archive record (requires Owner/Manager/Chef role)");
    }
    setDeleteTarget(null);
    await loadData();
  }

  const filteredRecords =
    categoryFilter === "all"
      ? records
      : records.filter((r) => r.waste_category === categoryFilter);

  const columns: DataTableColumn<WasteRow>[] = [
    {
      accessorKey: "recorded_at",
      header: "Timestamp",
      cell: ({ row }) => (
        <span className="text-xs text-slate-400">{formatDateTime(row.original.recorded_at)}</span>
      ),
    },
    {
      accessorKey: "waste_category",
      header: "Category",
      cell: ({ row }) => (
        <Badge variant="secondary">{row.original.waste_category.replace(/_/g, " ")}</Badge>
      ),
    },
    {
      id: "item",
      header: "Dish / Ingredient",
      cell: ({ row }) => (
        <span className="text-sm font-medium text-white">
          {row.original.menu_items?.name || row.original.ingredients?.name || "General Kitchen"}
        </span>
      ),
    },
    {
      accessorKey: "quantity_wasted_kg",
      header: "Weight (kg)",
      cell: ({ row }) => (
        <span className="font-semibold tabular-nums">
          {Number(row.original.quantity_wasted_kg).toFixed(2)} kg
        </span>
      ),
    },
    {
      accessorKey: "estimated_cost",
      header: "Cost Loss",
      cell: ({ row }) => (
        <span className="text-red-400 font-medium tabular-nums">
          {formatCurrency(Number(row.original.estimated_cost), activeRestaurant?.currency)}
        </span>
      ),
    },
    {
      accessorKey: "source",
      header: "Source",
      cell: ({ row }) => (
        <Badge variant={row.original.source === "ai_vision_verified" ? "success" : "outline"}>
          {row.original.source.replace(/_/g, " ")}
        </Badge>
      ),
    },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => openEdit(row.original)}
            className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
            title="Edit waste record"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(row.original)}
            className="rounded p-1 text-slate-400 hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
            title="Archive waste record"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <Card className="lg:col-span-4 h-fit">
        <CardHeader>
          <CardTitle>Log Food Waste</CardTitle>
          <CardDescription>
            Record kitchen prep trim, spoilage, or plate leftovers
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Category</label>
              <Select data-tour="waste.category" {...form.register("wasteCategory")}>
                <option value="plate_leftover">Plate Leftover</option>
                <option value="prep_trim">Prep Trim</option>
                <option value="overproduction">Overproduction</option>
                <option value="spoilage">Spoilage</option>
                <option value="expired">Expired Stock</option>
                <option value="burnt_or_damaged">Burnt or Damaged</option>
              </Select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Menu Item (optional)
              </label>
              <Select data-tour="waste.dish" {...form.register("menuItemId")}>
                <option value="">None / General</option>
                {menuItems.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Ingredient (optional)
              </label>
              <Select {...form.register("ingredientId")}>
                <option value="">None</option>
                {ingredients.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Weight (kg)
                </label>
                <Input
                  type="number"
                  step="0.01"
                  data-tour="waste.kg"
                  {...form.register("quantityWastedKg", { valueAsNumber: true })}
                />
                {form.formState.errors.quantityWastedKg && (
                  <p className="mt-1 text-[11px] text-red-400">
                    {form.formState.errors.quantityWastedKg.message}
                  </p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Cost Override ({activeRestaurant?.currency || "USD"})
                </label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="Auto if ingredient"
                  data-tour="waste.cost"
                  {...form.register("estimatedCost", {
                    setValueAs: (v) => (v === "" ? undefined : Number(v)),
                  })}
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Meal Period</label>
              <Select data-tour="waste.meal" {...form.register("mealPeriod")}>
                <option value="breakfast">Breakfast</option>
                <option value="lunch">Lunch</option>
                <option value="dinner">Dinner</option>
                <option value="all_day">All Day</option>
              </Select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Notes</label>
              <Textarea
                rows={2}
                placeholder="Context or station observation..."
                data-tour="waste.notes"
                {...form.register("reasonNotes")}
              />
            </div>

            <Button type="submit" disabled={submitting} className="w-full" data-tour="waste.submit">
              <Plus className="h-4 w-4" />
              {submitting ? "Saving..." : "Record Waste Entry"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="lg:col-span-8">
        <Card>
          <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Waste Ledger (Last 60 Days)</CardTitle>
              <CardDescription>
                Real-time waste records isolated to {activeRestaurant?.name}
              </CardDescription>
            </div>
            <Select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-44 text-xs"
            >
              <option value="all">All categories</option>
              <option value="plate_leftover">Plate Leftover</option>
              <option value="prep_trim">Prep Trim</option>
              <option value="overproduction">Overproduction</option>
              <option value="spoilage">Spoilage</option>
              <option value="expired">Expired</option>
              <option value="burnt_or_damaged">Burnt or Damaged</option>
            </Select>
          </CardHeader>
          <CardContent>
            {loading ? (
              <LoadingState />
            ) : error ? (
              <ErrorState message={error} onRetry={loadData} />
            ) : (
              <DataTable
                columns={columns}
                data={filteredRecords}
                searchPlaceholder="Filter by category, dish, or notes..."
                emptyMessage="No waste records logged yet."
              />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Edit Modal */}
      {editingRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <Card className="w-full max-w-md">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Edit Waste Record</CardTitle>
              <Button variant="ghost" size="icon" onClick={() => setEditingRow(null)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveEdit} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Category</label>
                  <Select value={editCategory} onChange={(e) => setEditCategory(e.target.value)}>
                    <option value="plate_leftover">Plate Leftover</option>
                    <option value="prep_trim">Prep Trim</option>
                    <option value="overproduction">Overproduction</option>
                    <option value="spoilage">Spoilage</option>
                    <option value="expired">Expired</option>
                    <option value="burnt_or_damaged">Burnt or Damaged</option>
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">Weight (kg)</label>
                    <Input
                      type="number"
                      step="0.01"
                      required
                      value={editKg}
                      onChange={(e) => setEditKg(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">Cost Loss</label>
                    <Input
                      type="number"
                      step="0.01"
                      required
                      value={editCost}
                      onChange={(e) => setEditCost(e.target.value)}
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Notes</label>
                  <Textarea
                    rows={2}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setEditingRow(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={submitting}>
                    Save Changes
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Delete Confirmation */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <Card className="w-full max-w-sm">
            <CardHeader>
              <CardTitle>Archive Waste Record?</CardTitle>
              <CardDescription>
                Soft-delete {Number(deleteTarget.quantity_wasted_kg).toFixed(2)} kg (
                {deleteTarget.waste_category.replace(/_/g, " ")}) from active analytics.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={confirmDelete}>
                Archive Record
              </Button>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

export default function WastePage() {
  return (
    <AppShell
      title="Waste Management"
      subtitle="Capture, edit, categorize, and audit food waste across meal periods"
    >
      <WasteContent />
    </AppShell>
  );
}
