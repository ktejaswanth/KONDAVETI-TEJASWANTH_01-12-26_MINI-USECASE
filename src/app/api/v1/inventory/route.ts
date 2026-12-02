import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/response";
import { calculateReplenishment } from "@/lib/calculations/operations";
import { explainInventoryRiskWithGemini } from "@/lib/gemini/geminiRecommendationService";
import { requireRestaurantContext } from "@/lib/supabase/server";

const updateInventoryMetaSchema = z.object({
  restaurantId: z.string().uuid().optional(),
  inventoryId: z.string().uuid(),
  incomingOrderQuantity: z.number().min(0).optional(),
  nearestExpiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

const inventoryActionSchema = z.object({
  restaurantId: z.string().uuid().optional(),
  action: z.enum(["scan_alerts", "explain_risk"]),
});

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

export async function PATCH(req: NextRequest) {
  try {
    const body = updateInventoryMetaSchema.parse(await req.json());
    const ctx = await requireRestaurantContext(body.restaurantId);

    const updates: Record<string, unknown> = {};
    if (body.incomingOrderQuantity !== undefined) {
      updates.incoming_order_quantity = body.incomingOrderQuantity;
    }
    if (body.nearestExpiryDate !== undefined) {
      updates.nearest_expiry_date = body.nearestExpiryDate;
    }

    const { data, error } = await ctx.supabase
      .from("inventory")
      .update(updates)
      .eq("id", body.inventoryId)
      .eq("restaurant_id", ctx.restaurantId)
      .select("*")
      .single();

    if (error) throw error;
    return NextResponse.json({ inventory: data });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = inventoryActionSchema.parse(await req.json());
    const ctx = await requireRestaurantContext(body.restaurantId);

    const [{ data: invRows }, { data: recipes }, { data: latestForecast }] = await Promise.all([
      ctx.supabase
        .from("inventory")
        .select(
          "id, quantity_on_hand, incoming_order_quantity, unit, nearest_expiry_date, ingredients!inner(id, name, unit, unit_cost, safety_stock, deleted_at)"
        )
        .eq("restaurant_id", ctx.restaurantId),
      ctx.supabase
        .from("menu_item_ingredients")
        .select("ingredient_id, quantity_per_serving, prep_loss_factor, menu_items(name)")
        .eq("restaurant_id", ctx.restaurantId),
      ctx.supabase
        .from("demand_forecasts")
        .select("horizon_days, forecast_results(menu_item_id, predicted_servings)")
        .eq("restaurant_id", ctx.restaurantId)
        .eq("status", "completed")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const activeRows = (invRows || []).filter((r) => {
      const ing = Array.isArray(r.ingredients) ? r.ingredients[0] : r.ingredients;
      return ing && !ing.deleted_at;
    });

    if (body.action === "scan_alerts") {
      const alerts: Array<{
        restaurant_id: string;
        type: string;
        severity: string;
        title: string;
        message: string;
        action_url: string;
      }> = [];

      for (const row of activeRows) {
        const ing = Array.isArray(row.ingredients) ? row.ingredients[0] : row.ingredients;
        const qty = Number(row.quantity_on_hand || 0);
        const safety = Number(ing.safety_stock || 0);
        const expiryDays = row.nearest_expiry_date
          ? Math.ceil(
              (new Date(row.nearest_expiry_date).getTime() - Date.now()) /
                (1000 * 60 * 60 * 24)
            )
          : null;

        if (qty <= 0 || qty < safety) {
          alerts.push({
            restaurant_id: ctx.restaurantId,
            type: "inventory_alert",
            severity: qty <= 0 ? "critical" : "warning",
            title: `${qty <= 0 ? "Out of Stock" : "Low Stock"}: ${ing.name}`,
            message: `${qty} ${row.unit} on hand (safety stock: ${safety} ${row.unit}).`,
            action_url: "/inventory",
          });
        }
        if (expiryDays !== null && expiryDays <= 3) {
          alerts.push({
            restaurant_id: ctx.restaurantId,
            type: "inventory_alert",
            severity: expiryDays <= 1 ? "critical" : "warning",
            title: `Expiring Soon: ${ing.name}`,
            message: `Nearest expiry is ${row.nearest_expiry_date} (${expiryDays} day(s) remaining).`,
            action_url: "/inventory",
          });
        }
      }

      if (alerts.length > 0) {
        await ctx.supabase.from("notifications").insert(alerts);
      }
      return NextResponse.json({ created: alerts.length, alerts });
    }

    // explain_risk via Gemini
    const demandByItem: Record<string, number> = {};
    const fResults = latestForecast?.forecast_results || [];
    for (const fr of Array.isArray(fResults) ? fResults : []) {
      const row = fr as { menu_item_id: string; predicted_servings: number };
      demandByItem[row.menu_item_id] =
        (demandByItem[row.menu_item_id] || 0) + Number(row.predicted_servings || 0);
    }

    const predictions = activeRows.map((row) => {
      const ing = Array.isArray(row.ingredients) ? row.ingredients[0] : row.ingredients;
      const deps = (recipes || []).filter((rec) => rec.ingredient_id === ing.id);
      const totalUsage = deps.reduce((sum, rec) => {
        const loss = 1 + Number(rec.prep_loss_factor || 0);
        return sum + Number(rec.quantity_per_serving) * loss * 10;
      }, 0);
      return calculateReplenishment(
        1,
        {
          ingredientId: ing.id,
          ingredientName: ing.name,
          unit: ing.unit,
          unitCost: Number(ing.unit_cost || 0),
          quantityPerServing: totalUsage,
          prepLossFactor: 0,
          availableStock: Number(row.quantity_on_hand || 0),
          incomingStock: Number(row.incoming_order_quantity || 0),
          safetyStock: Number(ing.safety_stock || 0),
        },
        Number(latestForecast?.horizon_days || 7)
      );
    });

    const dependencies = (recipes || []).map((r) => {
      const m = Array.isArray(r.menu_items) ? r.menu_items[0] : r.menu_items;
      return { ingredientId: r.ingredient_id, dish: m?.name || "Menu Item" };
    });

    const explanation = await explainInventoryRiskWithGemini({
      restaurantId: ctx.restaurantId,
      userId: ctx.userId,
      inventoryPredictions: predictions,
      menuDependencies: dependencies,
    });

    return NextResponse.json({ explanation });
  } catch (err) {
    return handleApiError(err);
  }
}
