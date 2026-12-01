import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/response";
import { runPrepOptimizationMl } from "@/lib/ml/client";
import { requireRestaurantContext } from "@/lib/supabase/server";

const prepActionSchema = z.object({
  restaurantId: z.string().uuid().optional(),
  action: z.enum(["generate", "approve", "toggle_item", "update_actual"]),
  planDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  mealPeriod: z.enum(["breakfast", "lunch", "dinner", "all_day"]).default("all_day"),
  planId: z.string().uuid().optional(),
  itemId: z.string().uuid().optional(),
  isChecked: z.boolean().optional(),
  approvedPrepServings: z.number().int().min(0).optional(),
  actualPreparedServings: z.number().int().min(0).optional(),
  actualServedServings: z.number().int().min(0).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const restaurantId = req.nextUrl.searchParams.get("restaurantId");
    const ctx = await requireRestaurantContext(restaurantId);

    const [{ data: plans, error }, { data: recipes }, { data: inv }] = await Promise.all([
      ctx.supabase
        .from("preparation_plans")
        .select("*, preparation_plan_items(*, menu_items(id, name))")
        .eq("restaurant_id", ctx.restaurantId)
        .is("deleted_at", null)
        .order("plan_date", { ascending: false })
        .limit(10),
      ctx.supabase
        .from("menu_item_ingredients")
        .select("menu_item_id, ingredient_id, quantity_per_serving, prep_loss_factor, ingredients(name, unit)")
        .eq("restaurant_id", ctx.restaurantId),
      ctx.supabase
        .from("inventory")
        .select("ingredient_id, quantity_on_hand, unit, ingredients(name)")
        .eq("restaurant_id", ctx.restaurantId),
    ]);

    if (error) throw error;
    return NextResponse.json({
      plans: plans || [],
      recipes: recipes || [],
      inventory: inv || [],
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = prepActionSchema.parse(await req.json());
    const ctx = await requireRestaurantContext(body.restaurantId);

    if (body.action === "approve" && body.planId) {
      if (!["owner", "manager", "chef"].includes(ctx.role)) {
        return NextResponse.json(
          { error: "Only owners, managers, or chefs can approve preparation plans." },
          { status: 403 }
        );
      }

      const { data: plan, error } = await ctx.supabase
        .from("preparation_plans")
        .update({
          status: "approved",
          approved_by: ctx.userId,
          approved_at: new Date().toISOString(),
        })
        .eq("id", body.planId)
        .eq("restaurant_id", ctx.restaurantId)
        .select("*, preparation_plan_items(*, menu_items(id, name))")
        .single();

      if (error) throw error;
      return NextResponse.json({ plan });
    }

    if (body.action === "toggle_item" && body.itemId) {
      const { data, error } = await ctx.supabase
        .from("preparation_plan_items")
        .update({ is_checked: Boolean(body.isChecked) })
        .eq("id", body.itemId)
        .eq("restaurant_id", ctx.restaurantId)
        .select("*")
        .single();
      if (error) throw error;
      return NextResponse.json({ item: data });
    }

    if (body.action === "update_actual" && body.itemId) {
      const updates: Record<string, unknown> = {};
      if (body.approvedPrepServings !== undefined)
        updates.approved_prep_servings = body.approvedPrepServings;
      if (body.actualPreparedServings !== undefined)
        updates.actual_prepared_servings = body.actualPreparedServings;
      if (body.actualServedServings !== undefined)
        updates.actual_served_servings = body.actualServedServings;

      const { data, error } = await ctx.supabase
        .from("preparation_plan_items")
        .update(updates)
        .eq("id", body.itemId)
        .eq("restaurant_id", ctx.restaurantId)
        .select("*")
        .single();
      if (error) throw error;
      return NextResponse.json({ item: data });
    }

    // Generate optimized preparation plan for target date
    const targetDate =
      body.planDate || new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

    const [
      { data: forecast },
      { data: menuItems },
      { data: recipes },
      { data: inventory },
      { data: meals },
    ] = await Promise.all([
      ctx.supabase
        .from("demand_forecasts")
        .select("id, forecast_results(menu_item_id, forecast_date, predicted_servings)")
        .eq("restaurant_id", ctx.restaurantId)
        .eq("status", "completed")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      ctx.supabase
        .from("menu_items")
        .select("id, name")
        .eq("restaurant_id", ctx.restaurantId)
        .eq("is_active", true)
        .is("deleted_at", null),
      ctx.supabase
        .from("menu_item_ingredients")
        .select("menu_item_id, ingredient_id, quantity_per_serving, prep_loss_factor, unit, ingredients(name)")
        .eq("restaurant_id", ctx.restaurantId),
      ctx.supabase
        .from("inventory")
        .select("ingredient_id, quantity_on_hand, unit, ingredients(name)")
        .eq("restaurant_id", ctx.restaurantId),
      ctx.supabase
        .from("meal_records")
        .select("menu_item_id, quantity_prepared, quantity_sold")
        .eq("restaurant_id", ctx.restaurantId)
        .limit(500),
    ]);

    if (!menuItems || menuItems.length === 0) {
      return NextResponse.json(
        { error: "Add menu items first before generating a preparation plan." },
        { status: 400 }
      );
    }

    // Determine predicted servings for targetDate (or average recent sold if no forecast yet)
    const fResults = Array.isArray(forecast?.forecast_results) ? forecast.forecast_results : [];
    const forecastForDate = fResults.filter((r) => r.forecast_date === targetDate);
    const avgSoldByItem: Record<string, { prep: number; sold: number; count: number }> = {};
    for (const m of meals || []) {
      if (!avgSoldByItem[m.menu_item_id]) {
        avgSoldByItem[m.menu_item_id] = { prep: 0, sold: 0, count: 0 };
      }
      avgSoldByItem[m.menu_item_id].prep += Number(m.quantity_prepared || 0);
      avgSoldByItem[m.menu_item_id].sold += Number(m.quantity_sold || 0);
      avgSoldByItem[m.menu_item_id].count += 1;
    }

    const forecastItems = menuItems.map((item) => {
      const fMatch =
        forecastForDate.find((r) => r.menu_item_id === item.id) ||
        fResults.find((r) => r.menu_item_id === item.id);
      const avg = avgSoldByItem[item.id];
      const predicted = fMatch
        ? Number(fMatch.predicted_servings)
        : avg && avg.count > 0
          ? Number((avg.sold / avg.count).toFixed(1))
          : 0;
      return {
        menu_item_id: item.id,
        menu_item_name: item.name,
        predicted_servings: predicted,
      };
    });

    const wasteRatesByItem: Record<string, number> = {};
    for (const [mid, stat] of Object.entries(avgSoldByItem)) {
      wasteRatesByItem[mid] =
        stat.prep > 0 ? Math.max(0, (stat.prep - stat.sold) / stat.prep) : 0.05;
    }

    const mlPlan = await runPrepOptimizationMl({
      forecast_items: forecastItems,
      recipes: (recipes || []).map((r) => {
        const ing = Array.isArray(r.ingredients) ? r.ingredients[0] : r.ingredients;
        return {
          menu_item_id: r.menu_item_id,
          ingredient_id: r.ingredient_id,
          ingredient_name: ing?.name || "Unknown",
          unit: r.unit,
          quantity_per_serving: Number(r.quantity_per_serving),
          prep_loss_factor: Number(r.prep_loss_factor || 0),
        };
      }),
      inventory: (inventory || []).map((i) => {
        const ing = Array.isArray(i.ingredients) ? i.ingredients[0] : i.ingredients;
        return {
          ingredient_id: i.ingredient_id,
          ingredient_name: ing?.name || "Unknown",
          unit: i.unit,
          quantity_on_hand: Number(i.quantity_on_hand || 0),
        };
      }),
      waste_rates_by_item: wasteRatesByItem,
    });

    const { data: plan, error: planErr } = await ctx.supabase
      .from("preparation_plans")
      .upsert(
        {
          restaurant_id: ctx.restaurantId,
          plan_date: targetDate,
          meal_period: body.mealPeriod,
          status: "pending_approval",
          optimization_notes: mlPlan.optimization_notes,
          created_by: ctx.userId,
          deleted_at: null,
        },
        { onConflict: "restaurant_id,plan_date,meal_period" }
      )
      .select("*")
      .single();

    if (planErr) throw planErr;

    await ctx.supabase
      .from("preparation_plan_items")
      .delete()
      .eq("preparation_plan_id", plan.id);

    if (mlPlan.items.length > 0) {
      await ctx.supabase.from("preparation_plan_items").insert(
        mlPlan.items.map((it) => ({
          restaurant_id: ctx.restaurantId,
          preparation_plan_id: plan.id,
          menu_item_id: it.menu_item_id,
          predicted_demand_servings: it.predicted_demand_servings,
          recommended_prep_servings: it.recommended_prep_servings,
          expected_leftover_risk: it.expected_leftover_risk,
        }))
      );
    }

    const { data: fullPlan } = await ctx.supabase
      .from("preparation_plans")
      .select("*, preparation_plan_items(*, menu_items(id, name))")
      .eq("id", plan.id)
      .single();

    return NextResponse.json(
      {
        plan: fullPlan,
        ingredientRequirements: mlPlan.ingredient_requirements,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
