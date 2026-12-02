import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/response";
import { calculateCostPerServing } from "@/lib/calculations/operations";
import { requireRestaurantContext } from "@/lib/supabase/server";

const createMenuItemSchema = z.object({
  restaurantId: z.string().uuid().optional(),
  kind: z.enum(["menu_item", "category", "meal_record"]).default("menu_item"),
  name: z.string().trim().min(1).max(120).optional(),
  categoryId: z.string().uuid().nullable().optional(),
  sellingPrice: z.number().min(0).optional(),
  standardServingGrams: z.number().positive().nullable().optional(),
  standardServingsPerBatch: z.number().int().positive().default(1),
  description: z.string().max(500).optional(),
  ingredients: z
    .array(
      z.object({
        ingredientId: z.string().uuid(),
        quantityPerServing: z.number().positive(),
        unit: z.enum(["kg", "g", "l", "ml", "pcs", "bunch", "pack"]),
        prepLossFactor: z.number().min(0).max(0.95).default(0),
      })
    )
    .optional(),
  // Fields when logging a meal record
  menuItemId: z.string().uuid().optional(),
  serviceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  mealPeriod: z.enum(["breakfast", "lunch", "dinner", "all_day"]).optional(),
  quantityPrepared: z.number().int().min(0).optional(),
  quantitySold: z.number().int().min(0).optional(),
  isHoliday: z.boolean().optional(),
  specialEvent: z.string().max(120).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const restaurantId = req.nextUrl.searchParams.get("restaurantId");
    const ctx = await requireRestaurantContext(restaurantId);

    const [{ data: categories }, { data: items }, { data: meals }] = await Promise.all([
      ctx.supabase
        .from("menu_categories")
        .select("*")
        .eq("restaurant_id", ctx.restaurantId)
        .order("display_order", { ascending: true }),
      ctx.supabase
        .from("menu_items")
        .select(
          "*, menu_categories(id, name), menu_item_ingredients(id, ingredient_id, quantity_per_serving, unit, prep_loss_factor, ingredients(id, name, unit_cost, unit))"
        )
        .eq("restaurant_id", ctx.restaurantId)
        .is("deleted_at", null)
        .order("name", { ascending: true }),
      ctx.supabase
        .from("meal_records")
        .select("*, menu_items(name)")
        .eq("restaurant_id", ctx.restaurantId)
        .order("service_date", { ascending: false })
        .limit(120),
    ]);

    const enrichedItems = (items || []).map((item) => {
      const recipeRows = item.menu_item_ingredients || [];
      const costPerServing = calculateCostPerServing(
        recipeRows.map((r: { quantity_per_serving: number; prep_loss_factor: number; ingredients?: { unit_cost?: number } | Array<{ unit_cost?: number }> }) => {
          const ing = Array.isArray(r.ingredients) ? r.ingredients[0] : r.ingredients;
          return {
            quantityPerServing: Number(r.quantity_per_serving),
            unitCost: Number(ing?.unit_cost || 0),
            prepLossFactor: Number(r.prep_loss_factor || 0),
          };
        }),
        1
      );
      const price = Number(item.selling_price || 0);
      const marginPct = price > 0 ? Number((((price - costPerServing) / price) * 100).toFixed(1)) : 0;
      return { ...item, costPerServing, marginPct };
    });

    return NextResponse.json({
      categories: categories || [],
      items: enrichedItems,
      recentMeals: meals || [],
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = createMenuItemSchema.parse(await req.json());
    const ctx = await requireRestaurantContext(body.restaurantId);

    if (body.kind === "category") {
      if (!body.name) {
        return NextResponse.json({ error: "Category name is required" }, { status: 400 });
      }
      const { data, error } = await ctx.supabase
        .from("menu_categories")
        .insert({
          restaurant_id: ctx.restaurantId,
          name: body.name,
          description: body.description ?? null,
        })
        .select("*")
        .single();
      if (error) throw error;
      return NextResponse.json({ category: data }, { status: 201 });
    }

    if (body.kind === "meal_record") {
      if (!body.menuItemId || !body.serviceDate) {
        return NextResponse.json(
          { error: "menuItemId and serviceDate are required" },
          { status: 400 }
        );
      }
      const { data: menuItem } = await ctx.supabase
        .from("menu_items")
        .select("selling_price")
        .eq("id", body.menuItemId)
        .eq("restaurant_id", ctx.restaurantId)
        .single();

      const sold = body.quantitySold ?? 0;
      const revenue = Number((sold * Number(menuItem?.selling_price || 0)).toFixed(2));

      const { data, error } = await ctx.supabase
        .from("meal_records")
        .insert({
          restaurant_id: ctx.restaurantId,
          menu_item_id: body.menuItemId,
          service_date: body.serviceDate,
          meal_period: body.mealPeriod ?? "all_day",
          quantity_prepared: body.quantityPrepared ?? sold,
          quantity_sold: sold,
          revenue_total: revenue,
          is_holiday: body.isHoliday ?? false,
          special_event: body.specialEvent ?? null,
          recorded_by: ctx.userId,
        })
        .select("*, menu_items(name)")
        .single();
      if (error) throw error;
      return NextResponse.json({ mealRecord: data }, { status: 201 });
    }

    if (!body.name || body.sellingPrice === undefined) {
      return NextResponse.json(
        { error: "Menu item name and sellingPrice are required" },
        { status: 400 }
      );
    }

    const { data: item, error: itemErr } = await ctx.supabase
      .from("menu_items")
      .insert({
        restaurant_id: ctx.restaurantId,
        category_id: body.categoryId ?? null,
        name: body.name,
        selling_price: body.sellingPrice,
        standard_serving_grams: body.standardServingGrams ?? null,
        standard_servings_per_batch: body.standardServingsPerBatch,
        description: body.description ?? null,
      })
      .select("*")
      .single();

    if (itemErr) throw itemErr;

    if (body.ingredients && body.ingredients.length > 0) {
      const recipeRows = body.ingredients.map((ing) => ({
        restaurant_id: ctx.restaurantId,
        menu_item_id: item.id,
        ingredient_id: ing.ingredientId,
        quantity_per_serving: ing.quantityPerServing,
        unit: ing.unit,
        prep_loss_factor: ing.prepLossFactor,
      }));
      const { error: recErr } = await ctx.supabase
        .from("menu_item_ingredients")
        .insert(recipeRows);
      if (recErr) throw recErr;
    }

    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

const updateMenuItemSchema = z.object({
  restaurantId: z.string().uuid().optional(),
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(120).optional(),
  categoryId: z.string().uuid().nullable().optional(),
  sellingPrice: z.number().min(0).optional(),
  standardServingGrams: z.number().positive().nullable().optional(),
  standardServingsPerBatch: z.number().int().positive().optional(),
  description: z.string().max(500).nullable().optional(),
  ingredients: z
    .array(
      z.object({
        ingredientId: z.string().uuid(),
        quantityPerServing: z.number().positive(),
        unit: z.enum(["kg", "g", "l", "ml", "pcs", "bunch", "pack"]),
        prepLossFactor: z.number().min(0).max(0.95).default(0),
      })
    )
    .optional(),
});

export async function PATCH(req: NextRequest) {
  try {
    const body = updateMenuItemSchema.parse(await req.json());
    const ctx = await requireRestaurantContext(body.restaurantId, [
      "owner",
      "manager",
      "chef",
    ]);

    const updates: Record<string, unknown> = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.categoryId !== undefined) updates.category_id = body.categoryId;
    if (body.sellingPrice !== undefined) updates.selling_price = body.sellingPrice;
    if (body.standardServingGrams !== undefined)
      updates.standard_serving_grams = body.standardServingGrams;
    if (body.standardServingsPerBatch !== undefined)
      updates.standard_servings_per_batch = body.standardServingsPerBatch;
    if (body.description !== undefined) updates.description = body.description;

    const { data: item, error } = await ctx.supabase
      .from("menu_items")
      .update(updates)
      .eq("id", body.id)
      .eq("restaurant_id", ctx.restaurantId)
      .is("deleted_at", null)
      .select("*")
      .single();

    if (error) throw error;

    if (body.ingredients !== undefined) {
      await ctx.supabase
        .from("menu_item_ingredients")
        .delete()
        .eq("menu_item_id", body.id)
        .eq("restaurant_id", ctx.restaurantId);

      if (body.ingredients.length > 0) {
        const { error: recErr } = await ctx.supabase
          .from("menu_item_ingredients")
          .insert(
            body.ingredients.map((ing) => ({
              restaurant_id: ctx.restaurantId,
              menu_item_id: body.id,
              ingredient_id: ing.ingredientId,
              quantity_per_serving: ing.quantityPerServing,
              unit: ing.unit,
              prep_loss_factor: ing.prepLossFactor,
            }))
          );
        if (recErr) throw recErr;
      }
    }

    return NextResponse.json({ item });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id");
    const restaurantId = req.nextUrl.searchParams.get("restaurantId");
    if (!id) {
      return NextResponse.json({ error: "id is required" }, { status: 400 });
    }
    const ctx = await requireRestaurantContext(restaurantId, ["owner", "manager", "chef"]);

    const { error } = await ctx.supabase
      .from("menu_items")
      .update({ deleted_at: new Date().toISOString(), is_active: false })
      .eq("id", id)
      .eq("restaurant_id", ctx.restaurantId);

    if (error) throw error;
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
