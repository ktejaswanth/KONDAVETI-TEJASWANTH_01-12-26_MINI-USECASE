import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/response";
import { calculateReplenishment } from "@/lib/calculations/operations";
import { requireRestaurantContext } from "@/lib/supabase/server";

export async function GET(req: NextRequest) {
  try {
    const restaurantId = req.nextUrl.searchParams.get("restaurantId");
    const ctx = await requireRestaurantContext(restaurantId);

    const [
      { data: invRows, error: invErr },
      { data: recipes },
      { data: latestForecast },
      { data: recentTx },
    ] = await Promise.all([
      ctx.supabase
        .from("inventory")
        .select(
          "*, ingredients!inner(id, name, category, unit, unit_cost, par_level, safety_stock, shelf_life_days, storage_type, supplier_name, deleted_at)"
        )
        .eq("restaurant_id", ctx.restaurantId),
      ctx.supabase
        .from("menu_item_ingredients")
        .select("menu_item_id, ingredient_id, quantity_per_serving, prep_loss_factor")
        .eq("restaurant_id", ctx.restaurantId),
      ctx.supabase
        .from("demand_forecasts")
        .select("id, horizon_days, forecast_results(menu_item_id, predicted_servings)")
        .eq("restaurant_id", ctx.restaurantId)
        .eq("status", "completed")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      ctx.supabase
        .from("inventory_transactions")
        .select("*, ingredients(name, unit)")
        .eq("restaurant_id", ctx.restaurantId)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    if (invErr) throw invErr;

    // Sum predicted servings per menu_item_id across forecast horizon
    const demandByMenuItem: Record<string, number> = {};
    const fResults = latestForecast?.forecast_results || [];
    for (const r of Array.isArray(fResults) ? fResults : []) {
      demandByMenuItem[r.menu_item_id] =
        (demandByMenuItem[r.menu_item_id] || 0) + Number(r.predicted_servings || 0);
    }

    const horizonDays = Number(latestForecast?.horizon_days || 7);

    const predictions = (invRows || [])
      .filter((row) => {
        const ing = Array.isArray(row.ingredients) ? row.ingredients[0] : row.ingredients;
        return ing && !ing.deleted_at;
      })
      .map((row) => {
        const ing = Array.isArray(row.ingredients) ? row.ingredients[0] : row.ingredients;
        // Expected usage across all menu items using this ingredient
        const ingRecipes = (recipes || []).filter((rec) => rec.ingredient_id === ing.id);
        let totalForecastedUsage = 0;
        for (const rec of ingRecipes) {
          const itemDemand = demandByMenuItem[rec.menu_item_id] || 0;
          const lossMult = 1 + Math.max(0, Math.min(0.95, Number(rec.prep_loss_factor || 0)));
          totalForecastedUsage += itemDemand * Number(rec.quantity_per_serving) * lossMult;
        }

        const rep = calculateReplenishment(
          1,
          {
            ingredientId: ing.id,
            ingredientName: ing.name,
            unit: ing.unit,
            unitCost: Number(ing.unit_cost || 0),
            quantityPerServing: totalForecastedUsage,
            prepLossFactor: 0,
            availableStock: Number(row.quantity_on_hand || 0),
            incomingStock: Number(row.incoming_order_quantity || 0),
            safetyStock: Number(ing.safety_stock || 0),
          },
          horizonDays
        );

        const expiryDays = row.nearest_expiry_date
          ? Math.ceil(
              (new Date(row.nearest_expiry_date).getTime() - Date.now()) /
                (1000 * 60 * 60 * 24)
            )
          : null;

        return {
          ...row,
          ingredient: ing,
          prediction: rep,
          expiryDays,
          expiryRisk:
            expiryDays !== null && expiryDays <= 3
              ? "high"
              : expiryDays !== null && expiryDays <= 7
              ? "medium"
              : "low",
        };
      });

    return NextResponse.json({
      inventory: predictions,
      recentTransactions: recentTx || [],
      forecastHorizonDays: latestForecast ? horizonDays : null,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
