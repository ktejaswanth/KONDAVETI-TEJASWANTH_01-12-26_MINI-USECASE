"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { type DataTableColumn, DataTable } from "@/components/ui/data-table";
import { Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { useRestaurant } from "@/components/layout/RestaurantContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  waste_category: string;
  quantity_wasted_kg: number;
  estimated_cost: number;
  meal_period: string;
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
  const [ingredients, setIngredients] = React.useState<Array<{ id: string; name: string; unit_cost: number }>>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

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
    setLoading(true);
    setError(null);
    try {
      const [wRes, mRes, iRes] = await Promise.all([
        fetch(`/api/v1/waste?restaurantId=${activeRestaurant.id}&days=60`, { cache: "no-store" }),
        fetch(`/api/v1/menu?restaurantId=${activeRestaurant.id}`, { cache: "no-store" }),
        fetch(`/api/v1/ingredients?restaurantId=${activeRestaurant.id}`, { cache: "no-store" }),
      ]);
      const [wJson, mJson, iJson] = await Promise.all([wRes.json(), mRes.json(), iRes.json()]);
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
    loadData();
  }, [loadData]);

  useRestaurantRealtime(activeRestaurant?.id, ["waste_records"], loadData);

  async function onSubmit(values: WasteFormValues) {
    if (!activeRestaurant) return;
    setSubmitting(true);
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

  async function handleDelete(id: string) {
    if (!activeRestaurant) return;
    await fetch(`/api/v1/waste?id=${id}&restaurantId=${activeRestaurant.id}`, {
      method: "DELETE",
    });
    await loadData();
  }

  const columns: DataTableColumn<WasteRow>[] = [
    {
      accessorKey: "recorded_at",
      header: "Timestamp",
      cell: ({ row }) => (
        <span className="text-xs text-slate-600">{formatDateTime(row.original.recorded_at)}</span>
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
        <span className="text-sm font-medium text-slate-900">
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
        <span className="text-red-700 font-medium tabular-nums">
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
        <button
          type="button"
          onClick={() => handleDelete(row.original.id)}
          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
          title="Archive waste record"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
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
              <label className="mb-1 block text-xs font-medium text-slate-700">Category</label>
              <Select {...form.register("wasteCategory")}>
                <option value="plate_leftover">Plate Leftover</option>
                <option value="prep_trim">Prep Trim</option>
                <option value="overproduction">Overproduction</option>
                <option value="spoilage">Spoilage</option>
                <option value="expired">Expired Stock</option>
                <option value="burnt_or_damaged">Burnt or Damaged</option>
              </Select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Menu Item (optional)
              </label>
              <Select {...form.register("menuItemId")}>
                <option value="">None / General</option>
                {menuItems.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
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
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Weight (kg)
                </label>
                <Input
                  type="number"
                  step="0.01"
                  {...form.register("quantityWastedKg", { valueAsNumber: true })}
                />
                {form.formState.errors.quantityWastedKg && (
                  <p className="mt-1 text-[11px] text-red-600">
                    {form.formState.errors.quantityWastedKg.message}
                  </p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Cost Override ({activeRestaurant?.currency || "USD"})
                </label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="Auto if ingredient"
                  {...form.register("estimatedCost", {
                    setValueAs: (v) => (v === "" ? undefined : Number(v)),
                  })}
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Meal Period</label>
              <Select {...form.register("mealPeriod")}>
                <option value="breakfast">Breakfast</option>
                <option value="lunch">Lunch</option>
                <option value="dinner">Dinner</option>
                <option value="all_day">All Day</option>
              </Select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Notes</label>
              <Textarea
                rows={2}
                placeholder="Context or station observation..."
                {...form.register("reasonNotes")}
              />
            </div>

            <Button type="submit" disabled={submitting} className="w-full">
              <Plus className="h-4 w-4" />
              {submitting ? "Saving..." : "Record Waste Entry"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="lg:col-span-8">
        <Card>
          <CardHeader>
            <CardTitle>Waste Ledger (Last 60 Days)</CardTitle>
            <CardDescription>
              Real-time waste records isolated to {activeRestaurant?.name}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <LoadingState />
            ) : error ? (
              <ErrorState message={error} onRetry={loadData} />
            ) : (
              <DataTable
                columns={columns}
                data={records}
                searchPlaceholder="Filter by category, dish, or notes..."
                emptyMessage="No waste records logged yet."
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function WastePage() {
  return (
    <AppShell
      title="Waste Management"
      subtitle="Capture, categorize, and audit food waste across meal periods"
    >
      <WasteContent />
    </AppShell>
  );
}
