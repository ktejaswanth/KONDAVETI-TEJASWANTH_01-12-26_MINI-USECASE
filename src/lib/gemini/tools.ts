import { Type, type FunctionDeclaration } from "@google/genai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { calculateCostPerServing, calculateSustainabilityImpact } from "@/lib/calculations/operations";

/**
 * Approved analytics tools exposed to Gemini via controlled function calling.
 * Every execution runs strictly through the user's RLS-scoped Supabase client
 * and explicit restaurant_id filters — Gemini can NEVER execute raw SQL.
 */
export const ASSISTANT_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "get_waste_summary",
    description:
      "Retrieve actual recorded food waste totals, cost, category breakdown, and top wasted dishes for a date window.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        days: {
          type: Type.NUMBER,
          description: "Number of past days to summarize (e.g., 1 for today, 7 for week, 30 for month).",
        },
      },
      required: ["days"],
    },
  },
  {
    name: "get_menu_performance",
    description:
      "Retrieve menu items with selling prices, recipe cost per serving, meals sold, prepared counts, and associated waste.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        days: { type: Type.NUMBER, description: "Lookback days (default 30)." },
      },
    },
  },
  {
    name: "get_inventory_status",
    description:
      "Retrieve current ingredient inventory quantities, safety stock, expiry dates, and low-stock/critical alerts.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "get_ingredient_consumption",
    description:
      "Retrieve recent ingredient inventory transactions (usage, waste, purchase, adjustments) over the last N days.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        days: { type: Type.NUMBER, description: "Lookback days (default 14)." },
      },
    },
  },
  {
    name: "get_demand_forecast",
    description:
      "Retrieve the latest ML demand forecast (predicted servings per menu item, horizon, model metrics, and summary).",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "get_financial_summary",
    description:
      "Retrieve meal revenue, waste financial loss, and estimated cost breakdown over the specified number of days.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        days: { type: Type.NUMBER, description: "Lookback days (default 30)." },
      },
    },
  },
  {
    name: "get_sustainability_summary",
    description:
      "Retrieve food saved, waste target progress, and estimated CO2e avoided using configured restaurant conversion factors.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "compare_date_ranges",
    description:
      "Compare two date ranges (YYYY-MM-DD) for food waste kg, waste cost, and meals served (e.g. this week vs last week).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        currentStart: { type: Type.STRING, description: "YYYY-MM-DD" },
        currentEnd: { type: Type.STRING, description: "YYYY-MM-DD" },
        previousStart: { type: Type.STRING, description: "YYYY-MM-DD" },
        previousEnd: { type: Type.STRING, description: "YYYY-MM-DD" },
      },
      required: ["currentStart", "currentEnd", "previousStart", "previousEnd"],
    },
  },
];

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - Math.max(0, Math.floor(days)));
  return d.toISOString();
}

function daysAgoDate(days: number): string {
  return daysAgoIso(days).slice(0, 10);
}

export async function executeApprovedAnalyticsTool(
  toolName: string,
  args: Record<string, unknown>,
  ctx: { supabase: SupabaseClient; restaurantId: string }
): Promise<Record<string, unknown>> {
  const { supabase, restaurantId } = ctx;

  switch (toolName) {
    case "get_waste_summary": {
      const days = Math.min(365, Math.max(1, Number(args.days || 7)));
      const sinceIso = days === 1 ? `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z` : daysAgoIso(days);

      const { data: records, error } = await supabase
        .from("waste_records")
        .select(
          "id, waste_category, quantity_wasted_kg, estimated_cost, servings_wasted, meal_period, recorded_at, reason_notes, menu_items(name)"
        )
        .eq("restaurant_id", restaurantId)
        .is("deleted_at", null)
        .gte("recorded_at", sinceIso)
        .order("recorded_at", { ascending: false })
        .limit(500);

      if (error) return { error: error.message };

      const totalKg = (records || []).reduce((s, r) => s + Number(r.quantity_wasted_kg || 0), 0);
      const totalCost = (records || []).reduce((s, r) => s + Number(r.estimated_cost || 0), 0);
      const byCategory: Record<string, number> = {};
      const byDish: Record<string, { kg: number; cost: number; count: number }> = {};

      for (const r of records || []) {
        byCategory[r.waste_category] =
          (byCategory[r.waste_category] || 0) + Number(r.quantity_wasted_kg || 0);
        const menuItem = Array.isArray(r.menu_items) ? r.menu_items[0] : r.menu_items;
        const dishName = menuItem?.name || "Unassigned / Prep";
        if (!byDish[dishName]) byDish[dishName] = { kg: 0, cost: 0, count: 0 };
        byDish[dishName].kg += Number(r.quantity_wasted_kg || 0);
        byDish[dishName].cost += Number(r.estimated_cost || 0);
        byDish[dishName].count += 1;
      }

      const topWastedDishes = Object.entries(byDish)
        .map(([dish, v]) => ({
          dish,
          wasteKg: Number(v.kg.toFixed(2)),
          wasteCost: Number(v.cost.toFixed(2)),
          events: v.count,
        }))
        .sort((a, b) => b.wasteKg - a.wasteKg)
        .slice(0, 8);

      return {
        windowDays: days,
        recordCount: (records || []).length,
        totalWasteKg: Number(totalKg.toFixed(2)),
        totalWasteCost: Number(totalCost.toFixed(2)),
        byCategoryKg: byCategory,
        topWastedDishes,
      };
    }

    case "get_menu_performance": {
      const days = Math.min(365, Math.max(1, Number(args.days || 30)));
      const sinceDate = daysAgoDate(days);

      const [{ data: items }, { data: meals }, { data: recipes }, { data: waste }] =
        await Promise.all([
          supabase
            .from("menu_items")
            .select("id, name, selling_price, standard_servings_per_batch, is_active")
            .eq("restaurant_id", restaurantId)
            .is("deleted_at", null),
          supabase
            .from("meal_records")
            .select("menu_item_id, quantity_prepared, quantity_sold, revenue_total")
            .eq("restaurant_id", restaurantId)
            .gte("service_date", sinceDate),
          supabase
            .from("menu_item_ingredients")
            .select("menu_item_id, quantity_per_serving, prep_loss_factor, ingredients(unit_cost)")
            .eq("restaurant_id", restaurantId),
          supabase
            .from("waste_records")
            .select("menu_item_id, quantity_wasted_kg, estimated_cost")
            .eq("restaurant_id", restaurantId)
            .is("deleted_at", null)
            .gte("recorded_at", daysAgoIso(days)),
        ]);

      const summary = (items || []).map((item) => {
        const itemMeals = (meals || []).filter((m) => m.menu_item_id === item.id);
        const prepared = itemMeals.reduce((s, m) => s + Number(m.quantity_prepared || 0), 0);
        const sold = itemMeals.reduce((s, m) => s + Number(m.quantity_sold || 0), 0);
        const revenue = itemMeals.reduce((s, m) => s + Number(m.revenue_total || 0), 0);
        const itemRecipes = (recipes || []).filter((r) => r.menu_item_id === item.id);
        const costPerServing = calculateCostPerServing(
          itemRecipes.map((r) => {
            const ing = Array.isArray(r.ingredients) ? r.ingredients[0] : r.ingredients;
            return {
              quantityPerServing: Number(r.quantity_per_serving),
              unitCost: Number(ing?.unit_cost || 0),
              prepLossFactor: Number(r.prep_loss_factor || 0),
            };
          }),
          1
        );
        const itemWaste = (waste || []).filter((w) => w.menu_item_id === item.id);
        const wasteKg = itemWaste.reduce((s, w) => s + Number(w.quantity_wasted_kg || 0), 0);
        const wasteCost = itemWaste.reduce((s, w) => s + Number(w.estimated_cost || 0), 0);

        return {
          menuItemId: item.id,
          name: item.name,
          sellingPrice: Number(item.selling_price),
          estimatedCostPerServing: costPerServing,
          preparedServings: prepared,
          soldServings: sold,
          unsoldGap: Math.max(0, prepared - sold),
          revenue: Number(revenue.toFixed(2)),
          wasteKg: Number(wasteKg.toFixed(2)),
          wasteCost: Number(wasteCost.toFixed(2)),
        };
      });

      return { windowDays: days, menuItems: summary };
    }

    case "get_inventory_status": {
      const { data: rows, error } = await supabase
        .from("inventory")
        .select(
          "id, quantity_on_hand, incoming_order_quantity, unit, nearest_expiry_date, ingredients!inner(id, name, category, unit_cost, par_level, safety_stock, deleted_at)"
        )
        .eq("restaurant_id", restaurantId);

      if (error) return { error: error.message };

      const items = (rows || [])
        .filter((r) => {
          const ing = Array.isArray(r.ingredients) ? r.ingredients[0] : r.ingredients;
          return ing && !ing.deleted_at;
        })
        .map((r) => {
          const ing = Array.isArray(r.ingredients) ? r.ingredients[0] : r.ingredients;
          const qty = Number(r.quantity_on_hand || 0);
          const safety = Number(ing.safety_stock || 0);
          const status =
            qty <= 0 ? "out_of_stock" : qty <= safety ? "low_stock" : "adequate";
          return {
            ingredientId: ing.id,
            name: ing.name,
            category: ing.category,
            quantityOnHand: qty,
            incomingOrderQuantity: Number(r.incoming_order_quantity || 0),
            safetyStock: safety,
            parLevel: Number(ing.par_level || 0),
            unit: r.unit,
            nearestExpiryDate: r.nearest_expiry_date,
            status,
          };
        });

      return {
        totalIngredientsTracked: items.length,
        lowOrCriticalCount: items.filter((i) => i.status !== "adequate").length,
        items,
      };
    }

    case "get_ingredient_consumption": {
      const days = Math.min(90, Math.max(1, Number(args.days || 14)));
      const { data: txs, error } = await supabase
        .from("inventory_transactions")
        .select("ingredient_id, transaction_type, quantity_delta, created_at, ingredients(name, unit)")
        .eq("restaurant_id", restaurantId)
        .gte("created_at", daysAgoIso(days))
        .order("created_at", { ascending: false })
        .limit(300);

      if (error) return { error: error.message };

      const byIngredient: Record<string, { name: string; unit: string; used: number; wasted: number; purchased: number }> = {};
      for (const tx of txs || []) {
        const ing = Array.isArray(tx.ingredients) ? tx.ingredients[0] : tx.ingredients;
        const key = tx.ingredient_id;
        if (!byIngredient[key]) {
          byIngredient[key] = {
            name: ing?.name || "Unknown",
            unit: ing?.unit || "",
            used: 0,
            wasted: 0,
            purchased: 0,
          };
        }
        const delta = Math.abs(Number(tx.quantity_delta || 0));
        if (tx.transaction_type === "usage") byIngredient[key].used += delta;
        if (tx.transaction_type === "waste") byIngredient[key].wasted += delta;
        if (tx.transaction_type === "purchase") byIngredient[key].purchased += delta;
      }

      return {
        windowDays: days,
        ingredients: Object.values(byIngredient),
      };
    }

    case "get_demand_forecast": {
      const { data: forecast } = await supabase
        .from("demand_forecasts")
        .select("*")
        .eq("restaurant_id", restaurantId)
        .eq("status", "completed")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!forecast) {
        return {
          available: false,
          message: "No completed demand forecast found yet. Generate a forecast on /forecasting.",
        };
      }

      const { data: results } = await supabase
        .from("forecast_results")
        .select("forecast_date, predicted_servings, lower_bound_servings, upper_bound_servings, menu_items(name)")
        .eq("demand_forecast_id", forecast.id)
        .order("forecast_date", { ascending: true })
        .limit(200);

      return {
        available: true,
        forecastId: forecast.id,
        horizonDays: forecast.horizon_days,
        modelName: forecast.model_name,
        modelMetrics: forecast.model_metrics,
        insufficientData: forecast.insufficient_data,
        aiSummary: forecast.ai_summary,
        predictions: (results || []).map((r) => {
          const item = Array.isArray(r.menu_items) ? r.menu_items[0] : r.menu_items;
          return {
            date: r.forecast_date,
            menuItem: item?.name || "Unknown",
            predictedServings: Number(r.predicted_servings),
            lowerBound: r.lower_bound_servings ? Number(r.lower_bound_servings) : null,
            upperBound: r.upper_bound_servings ? Number(r.upper_bound_servings) : null,
          };
        }),
      };
    }

    case "get_financial_summary": {
      const days = Math.min(365, Math.max(1, Number(args.days || 30)));
      const [{ data: meals }, { data: waste }] = await Promise.all([
        supabase
          .from("meal_records")
          .select("quantity_sold, revenue_total")
          .eq("restaurant_id", restaurantId)
          .gte("service_date", daysAgoDate(days)),
        supabase
          .from("waste_records")
          .select("quantity_wasted_kg, estimated_cost, waste_category")
          .eq("restaurant_id", restaurantId)
          .is("deleted_at", null)
          .gte("recorded_at", daysAgoIso(days)),
      ]);

      const totalRevenue = (meals || []).reduce((s, m) => s + Number(m.revenue_total || 0), 0);
      const totalMealsSold = (meals || []).reduce((s, m) => s + Number(m.quantity_sold || 0), 0);
      const totalWasteLoss = (waste || []).reduce((s, w) => s + Number(w.estimated_cost || 0), 0);
      const totalWasteKg = (waste || []).reduce((s, w) => s + Number(w.quantity_wasted_kg || 0), 0);

      return {
        windowDays: days,
        totalRevenue: Number(totalRevenue.toFixed(2)),
        totalMealsSold,
        totalWasteLoss: Number(totalWasteLoss.toFixed(2)),
        totalWasteKg: Number(totalWasteKg.toFixed(2)),
        wasteAsPctOfRevenue:
          totalRevenue > 0 ? Number(((totalWasteLoss / totalRevenue) * 100).toFixed(2)) : null,
      };
    }

    case "get_sustainability_summary": {
      const [{ data: restaurant }, { data: metrics }, { data: currentMonthWaste }] =
        await Promise.all([
          supabase
            .from("restaurants")
            .select("monthly_waste_target_kg, co2e_factor_kg_per_kg_waste, co2e_factor_source")
            .eq("id", restaurantId)
            .single(),
          supabase
            .from("sustainability_metrics")
            .select("*")
            .eq("restaurant_id", restaurantId)
            .order("metric_month", { ascending: false })
            .limit(6),
          supabase
            .from("waste_records")
            .select("quantity_wasted_kg")
            .eq("restaurant_id", restaurantId)
            .is("deleted_at", null)
            .gte("recorded_at", `${new Date().toISOString().slice(0, 7)}-01T00:00:00.000Z`),
        ]);

      const actualThisMonthKg = (currentMonthWaste || []).reduce(
        (s, w) => s + Number(w.quantity_wasted_kg || 0),
        0
      );
      const targetKg = Number(restaurant?.monthly_waste_target_kg || 150);
      const factor = Number(restaurant?.co2e_factor_kg_per_kg_waste || 2.5);

      const impact = calculateSustainabilityImpact({
        baselineWasteKg: targetKg,
        actualWasteKg: actualThisMonthKg,
        co2eFactorKgPerKgWaste: factor,
      });

      return {
        currentMonthActualWasteKg: Number(actualThisMonthKg.toFixed(2)),
        monthlyWasteTargetKg: targetKg,
        co2eFactorKgPerKgWaste: factor,
        co2eFactorSource: restaurant?.co2e_factor_source,
        ...impact,
        historicalMonths: metrics || [],
      };
    }

    case "compare_date_ranges": {
      const currentStart = String(args.currentStart || daysAgoDate(7));
      const currentEnd = String(args.currentEnd || daysAgoDate(0));
      const previousStart = String(args.previousStart || daysAgoDate(14));
      const previousEnd = String(args.previousEnd || daysAgoDate(7));

      const [currWaste, prevWaste, currMeals, prevMeals] = await Promise.all([
        supabase
          .from("waste_records")
          .select("quantity_wasted_kg, estimated_cost")
          .eq("restaurant_id", restaurantId)
          .is("deleted_at", null)
          .gte("recorded_at", `${currentStart}T00:00:00.000Z`)
          .lte("recorded_at", `${currentEnd}T23:59:59.999Z`),
        supabase
          .from("waste_records")
          .select("quantity_wasted_kg, estimated_cost")
          .eq("restaurant_id", restaurantId)
          .is("deleted_at", null)
          .gte("recorded_at", `${previousStart}T00:00:00.000Z`)
          .lte("recorded_at", `${previousEnd}T23:59:59.999Z`),
        supabase
          .from("meal_records")
          .select("quantity_sold")
          .eq("restaurant_id", restaurantId)
          .gte("service_date", currentStart)
          .lte("service_date", currentEnd),
        supabase
          .from("meal_records")
          .select("quantity_sold")
          .eq("restaurant_id", restaurantId)
          .gte("service_date", previousStart)
          .lte("service_date", previousEnd),
      ]);

      const sumWaste = (rows: Array<{ quantity_wasted_kg: number; estimated_cost: number }> | null) => ({
        wasteKg: Number((rows || []).reduce((s, r) => s + Number(r.quantity_wasted_kg || 0), 0).toFixed(2)),
        wasteCost: Number((rows || []).reduce((s, r) => s + Number(r.estimated_cost || 0), 0).toFixed(2)),
      });
      const sumMeals = (rows: Array<{ quantity_sold: number }> | null) =>
        (rows || []).reduce((s, r) => s + Number(r.quantity_sold || 0), 0);

      const current = { ...sumWaste(currWaste.data), mealsSold: sumMeals(currMeals.data) };
      const previous = { ...sumWaste(prevWaste.data), mealsSold: sumMeals(prevMeals.data) };

      return {
        currentRange: { start: currentStart, end: currentEnd, ...current },
        previousRange: { start: previousStart, end: previousEnd, ...previous },
        deltaWasteKg: Number((current.wasteKg - previous.wasteKg).toFixed(2)),
        deltaWasteCost: Number((current.wasteCost - previous.wasteCost).toFixed(2)),
      };
    }

    default:
      return { error: `Tool '${toolName}' is not permitted.` };
  }
}
