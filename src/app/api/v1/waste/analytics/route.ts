import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/response";
import { calculateSustainabilityImpact } from "@/lib/calculations/operations";
import { requireRestaurantContext } from "@/lib/supabase/server";

export async function GET(req: NextRequest) {
  try {
    const restaurantId = req.nextUrl.searchParams.get("restaurantId");
    const days = Math.min(365, Math.max(1, Number(req.nextUrl.searchParams.get("days") || "30")));
    const ctx = await requireRestaurantContext(restaurantId);

    const since = new Date();
    since.setUTCDate(since.getUTCDate() - days);
    const sinceIso = since.toISOString();
    const sinceDate = sinceIso.slice(0, 10);

    const [
      { data: restaurant },
      { data: wasteRows },
      { data: mealRows },
      { data: invRows },
      { data: forecast },
      { data: recommendations },
      { data: recipeRows },
    ] = await Promise.all([
      ctx.supabase
        .from("restaurants")
        .select("monthly_waste_target_kg, co2e_factor_kg_per_kg_waste, currency")
        .eq("id", ctx.restaurantId)
        .single(),
      ctx.supabase
        .from("waste_records")
        .select("id, quantity_wasted_kg, estimated_cost, waste_category, recorded_at, menu_item_id, menu_items(name)")
        .eq("restaurant_id", ctx.restaurantId)
        .is("deleted_at", null)
        .gte("recorded_at", sinceIso)
        .order("recorded_at", { ascending: true }),
      ctx.supabase
        .from("meal_records")
        .select("menu_item_id, service_date, quantity_prepared, quantity_sold, revenue_total")
        .eq("restaurant_id", ctx.restaurantId)
        .gte("service_date", sinceDate)
        .order("service_date", { ascending: true }),
      ctx.supabase
        .from("inventory")
        .select("quantity_on_hand, ingredients(safety_stock, deleted_at)")
        .eq("restaurant_id", ctx.restaurantId),
      ctx.supabase
        .from("demand_forecasts")
        .select("id, horizon_days, created_at, forecast_results(forecast_date, predicted_servings)")
        .eq("restaurant_id", ctx.restaurantId)
        .eq("status", "completed")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      ctx.supabase
        .from("ai_recommendations")
        .select("*")
        .eq("restaurant_id", ctx.restaurantId)
        .in("status", ["pending", "under_review"])
        .order("created_at", { ascending: false })
        .limit(5),
      ctx.supabase
        .from("menu_item_ingredients")
        .select("menu_item_id, quantity_per_serving, prep_loss_factor, ingredients(name, unit)")
        .eq("restaurant_id", ctx.restaurantId),
    ]);

    const totalWasteKg = (wasteRows || []).reduce(
      (s, r) => s + Number(r.quantity_wasted_kg || 0),
      0
    );
    const totalWasteCost = (wasteRows || []).reduce(
      (s, r) => s + Number(r.estimated_cost || 0),
      0
    );
    const totalMealsServed = (mealRows || []).reduce(
      (s, m) => s + Number(m.quantity_sold || 0),
      0
    );
    const totalMealsPrepared = (mealRows || []).reduce(
      (s, m) => s + Number(m.quantity_prepared || 0),
      0
    );
    const totalRevenue = (mealRows || []).reduce(
      (s, m) => s + Number(m.revenue_total || 0),
      0
    );

    const wastePercentage =
      totalMealsPrepared > 0
        ? Number((((totalMealsPrepared - totalMealsServed) / totalMealsPrepared) * 100).toFixed(1))
        : 0;

    // Daily waste trend series
    const trendByDate: Record<string, { date: string; wasteKg: number; cost: number }> = {};
    const byCategory: Record<string, number> = {};
    const byDish: Record<string, { name: string; wasteKg: number; cost: number }> = {};

    for (const r of wasteRows || []) {
      const dt = String(r.recorded_at).slice(0, 10);
      if (!trendByDate[dt]) trendByDate[dt] = { date: dt, wasteKg: 0, cost: 0 };
      trendByDate[dt].wasteKg += Number(r.quantity_wasted_kg || 0);
      trendByDate[dt].cost += Number(r.estimated_cost || 0);

      byCategory[r.waste_category] =
        (byCategory[r.waste_category] || 0) + Number(r.quantity_wasted_kg || 0);

      const menuItem = Array.isArray(r.menu_items) ? r.menu_items[0] : r.menu_items;
      const dishName = menuItem?.name || "Prep / Unassigned";
      if (!byDish[dishName]) byDish[dishName] = { name: dishName, wasteKg: 0, cost: 0 };
      byDish[dishName].wasteKg += Number(r.quantity_wasted_kg || 0);
      byDish[dishName].cost += Number(r.estimated_cost || 0);
    }

    const activeInv = (invRows || []).filter((r) => {
      const ing = Array.isArray(r.ingredients) ? r.ingredients[0] : r.ingredients;
      return ing && !ing.deleted_at;
    });
    const healthyInvCount = activeInv.filter((r) => {
      const ing = Array.isArray(r.ingredients) ? r.ingredients[0] : r.ingredients;
      return Number(r.quantity_on_hand || 0) > Number(ing?.safety_stock || 0);
    }).length;
    const inventoryHealthPct =
      activeInv.length > 0 ? Math.round((healthyInvCount / activeInv.length) * 100) : 100;

    const targetKg = Number(restaurant?.monthly_waste_target_kg || 150);
    const co2Factor = Number(restaurant?.co2e_factor_kg_per_kg_waste || 2.5);
    const sustainability = calculateSustainabilityImpact({
      baselineWasteKg: targetKg,
      actualWasteKg: totalWasteKg,
      co2eFactorKgPerKgWaste: co2Factor,
    });

    // Aggregate meals by date for actual demand chart
    const actualDemandByDate: Record<string, { date: string; served: number; prepared: number }> = {};
    for (const m of mealRows || []) {
      const dt = String(m.service_date);
      if (!actualDemandByDate[dt]) {
        actualDemandByDate[dt] = { date: dt, served: 0, prepared: 0 };
      }
      actualDemandByDate[dt].served += Number(m.quantity_sold || 0);
      actualDemandByDate[dt].prepared += Number(m.quantity_prepared || 0);
    }

    const forecastByDate: Record<string, number> = {};
    const fResults = forecast?.forecast_results || [];
    for (const fr of Array.isArray(fResults) ? fResults : []) {
      forecastByDate[fr.forecast_date] =
        (forecastByDate[fr.forecast_date] || 0) + Number(fr.predicted_servings || 0);
    }

    // Estimated ingredient consumption derived from prepared meals * recipe quantities
    const preparedByItem: Record<string, number> = {};
    for (const m of mealRows || []) {
      preparedByItem[m.menu_item_id] =
        (preparedByItem[m.menu_item_id] || 0) + Number(m.quantity_prepared || 0);
    }
    const consumptionMap: Record<string, { name: string; unit: string; consumedQty: number }> = {};
    for (const rec of recipeRows || []) {
      const prepCount = preparedByItem[rec.menu_item_id] || 0;
      if (prepCount <= 0) continue;
      const ing = Array.isArray(rec.ingredients) ? rec.ingredients[0] : rec.ingredients;
      const ingName = ing?.name || "Ingredient";
      const key = `${ingName}:${ing?.unit || "kg"}`;
      if (!consumptionMap[key]) {
        consumptionMap[key] = { name: ingName, unit: ing?.unit || "kg", consumedQty: 0 };
      }
      const lossMult = 1 + Number(rec.prep_loss_factor || 0);
      consumptionMap[key].consumedQty += prepCount * Number(rec.quantity_per_serving) * lossMult;
    }

    const recentActivity = (wasteRows || [])
      .slice(-8)
      .reverse()
      .map((w) => {
        const menuItem = Array.isArray(w.menu_items) ? w.menu_items[0] : w.menu_items;
        return {
          id: w.id,
          type: w.waste_category,
          label: menuItem?.name || "Kitchen Waste",
          quantityKg: Number(w.quantity_wasted_kg || 0),
          cost: Number(w.estimated_cost || 0),
          recordedAt: w.recorded_at,
        };
      });

    return NextResponse.json({
      currency: restaurant?.currency || "USD",
      windowDays: days,
      kpis: {
        totalWasteKg: Number(totalWasteKg.toFixed(2)),
        wastePercentage: Math.max(0, wastePercentage),
        financialLoss: Number(totalWasteCost.toFixed(2)),
        mealsServed: totalMealsServed,
        totalRevenue: Number(totalRevenue.toFixed(2)),
        foodSavedKg: sustainability.foodSavedKg,
        estimatedCo2eAvoidedKg: sustainability.estimatedCo2eAvoidedKg,
        inventoryHealthPct,
        totalTrackedIngredients: activeInv.length,
      },
      charts: {
        wasteTrend: Object.values(trendByDate).map((d) => ({
          ...d,
          wasteKg: Number(d.wasteKg.toFixed(2)),
          cost: Number(d.cost.toFixed(2)),
        })),
        wasteByCategory: Object.entries(byCategory).map(([category, kg]) => ({
          category,
          wasteKg: Number(kg.toFixed(2)),
        })),
        mostWastedDishes: Object.values(byDish)
          .map((d) => ({ ...d, wasteKg: Number(d.wasteKg.toFixed(2)), cost: Number(d.cost.toFixed(2)) }))
          .sort((a, b) => b.wasteKg - a.wasteKg)
          .slice(0, 6),
        actualDemand: Object.values(actualDemandByDate),
        predictedDemand: Object.entries(forecastByDate)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([date, predictedServings]) => ({
            date,
            predictedServings: Math.round(predictedServings),
          })),
        ingredientConsumption: Object.values(consumptionMap)
          .map((c) => ({ ...c, consumedQty: Number(c.consumedQty.toFixed(2)) }))
          .sort((a, b) => b.consumedQty - a.consumedQty)
          .slice(0, 8),
      },
      pendingRecommendations: recommendations || [],
      recentActivity,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
