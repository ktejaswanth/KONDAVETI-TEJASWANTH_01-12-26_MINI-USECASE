import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/response";
import { requireRestaurantContext } from "@/lib/supabase/server";

/**
 * Optional onboarding helper: populates 30 days of realistic operational kitchen
 * records directly into the user's authorized Supabase PostgreSQL tables
 * so forecasting, anomaly detection, and AI Assistant can be evaluated immediately.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const ctx = await requireRestaurantContext(body.restaurantId, ["owner", "manager"]);

    // Prevent duplicating if restaurant already has menu items
    const { count } = await ctx.supabase
      .from("menu_items")
      .select("id", { count: "exact", head: true })
      .eq("restaurant_id", ctx.restaurantId);

    if ((count || 0) > 0) {
      return NextResponse.json(
        { error: "Restaurant already contains menu data. Sample seed skipped." },
        { status: 409 }
      );
    }

    // 1. Categories
    const { data: categories, error: catErr } = await ctx.supabase
      .from("menu_categories")
      .insert([
        { restaurant_id: ctx.restaurantId, name: "Signature Mains", display_order: 1 },
        { restaurant_id: ctx.restaurantId, name: "Rice & Bowls", display_order: 2 },
        { restaurant_id: ctx.restaurantId, name: "Sides & Salads", display_order: 3 },
      ])
      .select("*");
    if (catErr) throw catErr;

    const mainCat = categories?.[0]?.id;
    const bowlCat = categories?.[1]?.id;

    // 2. Ingredients
    const { data: ingredients, error: ingErr } = await ctx.supabase
      .from("ingredients")
      .insert([
        { restaurant_id: ctx.restaurantId, name: "Aged Basmati Rice", category: "grains", unit: "kg", unit_cost: 2.8, par_level: 80, safety_stock: 25, shelf_life_days: 180, storage_type: "dry" },
        { restaurant_id: ctx.restaurantId, name: "Free-Range Chicken Breast", category: "protein", unit: "kg", unit_cost: 7.4, par_level: 50, safety_stock: 18, shelf_life_days: 5, storage_type: "chilled" },
        { restaurant_id: ctx.restaurantId, name: "Fresh Paneer", category: "dairy", unit: "kg", unit_cost: 6.2, par_level: 30, safety_stock: 10, shelf_life_days: 7, storage_type: "chilled" },
        { restaurant_id: ctx.restaurantId, name: "Mixed Seasonal Greens", category: "produce", unit: "kg", unit_cost: 4.5, par_level: 25, safety_stock: 8, shelf_life_days: 4, storage_type: "chilled" },
        { restaurant_id: ctx.restaurantId, name: "Cold-Pressed Olive Oil", category: "pantry", unit: "l", unit_cost: 9.5, par_level: 20, safety_stock: 6, shelf_life_days: 365, storage_type: "ambient" },
      ])
      .select("*");
    if (ingErr) throw ingErr;

    const ingMap = Object.fromEntries((ingredients || []).map((i) => [i.name, i]));

    // 3. Initial inventory
    const today = new Date();
    const soonDate = new Date(today.getTime() + 2 * 86_400_000).toISOString().slice(0, 10);
    const laterDate = new Date(today.getTime() + 14 * 86_400_000).toISOString().slice(0, 10);

    await ctx.supabase.from("inventory").insert([
      { restaurant_id: ctx.restaurantId, ingredient_id: ingMap["Aged Basmati Rice"].id, quantity_on_hand: 48, incoming_order_quantity: 20, unit: "kg", nearest_expiry_date: laterDate },
      { restaurant_id: ctx.restaurantId, ingredient_id: ingMap["Free-Range Chicken Breast"].id, quantity_on_hand: 11, incoming_order_quantity: 0, unit: "kg", nearest_expiry_date: soonDate },
      { restaurant_id: ctx.restaurantId, ingredient_id: ingMap["Fresh Paneer"].id, quantity_on_hand: 14, incoming_order_quantity: 5, unit: "kg", nearest_expiry_date: soonDate },
      { restaurant_id: ctx.restaurantId, ingredient_id: ingMap["Mixed Seasonal Greens"].id, quantity_on_hand: 6, incoming_order_quantity: 0, unit: "kg", nearest_expiry_date: soonDate },
      { restaurant_id: ctx.restaurantId, ingredient_id: ingMap["Cold-Pressed Olive Oil"].id, quantity_on_hand: 15, incoming_order_quantity: 0, unit: "l", nearest_expiry_date: laterDate },
    ]);

    // 4. Menu items
    const { data: menuItems, error: menuErr } = await ctx.supabase
      .from("menu_items")
      .insert([
        { restaurant_id: ctx.restaurantId, category_id: mainCat, name: "Chicken Biryani", selling_price: 16.5, standard_serving_grams: 420, standard_servings_per_batch: 20 },
        { restaurant_id: ctx.restaurantId, category_id: bowlCat, name: "Veg Biryani", selling_price: 13.0, standard_serving_grams: 380, standard_servings_per_batch: 20 },
        { restaurant_id: ctx.restaurantId, category_id: bowlCat, name: "Paneer Fried Rice", selling_price: 14.5, standard_serving_grams: 390, standard_servings_per_batch: 15 },
      ])
      .select("*");
    if (menuErr) throw menuErr;

    const menuMap = Object.fromEntries((menuItems || []).map((m) => [m.name, m]));

    // 5. Recipes
    await ctx.supabase.from("menu_item_ingredients").insert([
      { restaurant_id: ctx.restaurantId, menu_item_id: menuMap["Chicken Biryani"].id, ingredient_id: ingMap["Aged Basmati Rice"].id, quantity_per_serving: 0.14, unit: "kg", prep_loss_factor: 0.04 },
      { restaurant_id: ctx.restaurantId, menu_item_id: menuMap["Chicken Biryani"].id, ingredient_id: ingMap["Free-Range Chicken Breast"].id, quantity_per_serving: 0.18, unit: "kg", prep_loss_factor: 0.08 },
      { restaurant_id: ctx.restaurantId, menu_item_id: menuMap["Veg Biryani"].id, ingredient_id: ingMap["Aged Basmati Rice"].id, quantity_per_serving: 0.15, unit: "kg", prep_loss_factor: 0.04 },
      { restaurant_id: ctx.restaurantId, menu_item_id: menuMap["Veg Biryani"].id, ingredient_id: ingMap["Mixed Seasonal Greens"].id, quantity_per_serving: 0.09, unit: "kg", prep_loss_factor: 0.1 },
      { restaurant_id: ctx.restaurantId, menu_item_id: menuMap["Paneer Fried Rice"].id, ingredient_id: ingMap["Aged Basmati Rice"].id, quantity_per_serving: 0.14, unit: "kg", prep_loss_factor: 0.04 },
      { restaurant_id: ctx.restaurantId, menu_item_id: menuMap["Paneer Fried Rice"].id, ingredient_id: ingMap["Fresh Paneer"].id, quantity_per_serving: 0.12, unit: "kg", prep_loss_factor: 0.05 },
    ]);

    // 6. 28 days of historical meal & waste records for real ML training
    const mealRows = [];
    const wasteRows = [];
    for (let d = 28; d >= 1; d--) {
      const dt = new Date(today.getTime() - d * 86_400_000);
      const dateStr = dt.toISOString().slice(0, 10);
      const isWeekend = dt.getUTCDay() === 0 || dt.getUTCDay() === 6;
      const boost = isWeekend ? 18 : 0;

      const cbSold = 82 + boost + (d % 7);
      const vbSold = 54 + Math.round(boost * 0.6) + (d % 5);
      const pfrSold = 38 + Math.round(boost * 0.5) + (d % 4);

      mealRows.push(
        { restaurant_id: ctx.restaurantId, menu_item_id: menuMap["Chicken Biryani"].id, service_date: dateStr, meal_period: "dinner", quantity_prepared: cbSold + (d === 3 ? 28 : 6), quantity_sold: cbSold, revenue_total: Number((cbSold * 16.5).toFixed(2)) },
        { restaurant_id: ctx.restaurantId, menu_item_id: menuMap["Veg Biryani"].id, service_date: dateStr, meal_period: "lunch", quantity_prepared: vbSold + 4, quantity_sold: vbSold, revenue_total: Number((vbSold * 13.0).toFixed(2)) },
        { restaurant_id: ctx.restaurantId, menu_item_id: menuMap["Paneer Fried Rice"].id, service_date: dateStr, meal_period: "dinner", quantity_prepared: pfrSold + 9, quantity_sold: pfrSold, revenue_total: Number((pfrSold * 14.5).toFixed(2)) }
      );

      wasteRows.push(
        { restaurant_id: ctx.restaurantId, menu_item_id: menuMap["Chicken Biryani"].id, ingredient_id: ingMap["Free-Range Chicken Breast"].id, waste_category: d === 3 ? "overproduction" : "plate_leftover", quantity_wasted_kg: d === 3 ? 11.4 : 2.1 + (d % 3) * 0.4, estimated_cost: d === 3 ? 84.36 : 16.5, meal_period: "dinner", reason_notes: d === 3 ? "Unexpected rain slowed dinner dine-in traffic" : "Post-service plate clearance", recorded_at: `${dateStr}T21:30:00Z`, recorded_by: ctx.userId },
        { restaurant_id: ctx.restaurantId, menu_item_id: menuMap["Paneer Fried Rice"].id, ingredient_id: ingMap["Fresh Paneer"].id, waste_category: "plate_leftover", quantity_wasted_kg: 1.9 + (d % 4) * 0.3, estimated_cost: 12.8, meal_period: "dinner", reason_notes: "Large portion size often leaves rice & paneer", recorded_at: `${dateStr}T22:00:00Z`, recorded_by: ctx.userId }
      );
    }

    await ctx.supabase.from("meal_records").insert(mealRows);
    await ctx.supabase.from("waste_records").insert(wasteRows);

    return NextResponse.json({
      seeded: true,
      menuItems: menuItems?.length || 0,
      ingredients: ingredients?.length || 0,
      mealRecords: mealRows.length,
      wasteRecords: wasteRows.length,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
