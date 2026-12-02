import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/response";
import { calculateWasteCost } from "@/lib/calculations/operations";
import { createWasteRecordSchema } from "@/lib/security/validation";
import { requireRestaurantContext } from "@/lib/supabase/server";

const updateWasteRecordSchema = createWasteRecordSchema.partial().extend({
  id: z.string().uuid(),
});

export async function GET(req: NextRequest) {
  try {
    const restaurantId = req.nextUrl.searchParams.get("restaurantId");
    const days = Number(req.nextUrl.searchParams.get("days") || "30");
    const ctx = await requireRestaurantContext(restaurantId);

    const since = new Date();
    since.setUTCDate(since.getUTCDate() - Math.min(365, Math.max(1, days)));

    const { data, error } = await ctx.supabase
      .from("waste_records")
      .select("*, menu_items(id, name), ingredients(id, name, unit, unit_cost)")
      .eq("restaurant_id", ctx.restaurantId)
      .is("deleted_at", null)
      .gte("recorded_at", since.toISOString())
      .order("recorded_at", { ascending: false })
      .limit(250);

    if (error) throw error;
    return NextResponse.json({ records: data || [] });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = createWasteRecordSchema.parse(await req.json());
    const ctx = await requireRestaurantContext(body.restaurantId);

    let estimatedCost = body.estimatedCost;
    if (estimatedCost === undefined && body.ingredientId) {
      const { data: ing } = await ctx.supabase
        .from("ingredients")
        .select("unit_cost")
        .eq("id", body.ingredientId)
        .eq("restaurant_id", ctx.restaurantId)
        .maybeSingle();

      if (ing) {
        estimatedCost = calculateWasteCost(body.quantityWastedKg, Number(ing.unit_cost));
      }
    }

    const { data, error } = await ctx.supabase
      .from("waste_records")
      .insert({
        restaurant_id: ctx.restaurantId,
        menu_item_id: body.menuItemId ?? null,
        ingredient_id: body.ingredientId ?? null,
        waste_image_id: body.wasteImageId ?? null,
        waste_category: body.wasteCategory,
        quantity_wasted_kg: body.quantityWastedKg,
        estimated_cost: estimatedCost ?? 0,
        servings_wasted: body.servingsWasted ?? null,
        meal_period: body.mealPeriod,
        reason_notes: body.reasonNotes ?? null,
        source: body.source,
        recorded_by: ctx.userId,
      })
      .select("*, menu_items(id, name), ingredients(id, name)")
      .single();

    if (error) throw error;

    await ctx.supabase.from("audit_logs").insert({
      restaurant_id: ctx.restaurantId,
      actor_id: ctx.userId,
      action: "waste.recorded",
      entity_type: "waste_records",
      entity_id: data.id,
      metadata: {
        category: body.wasteCategory,
        kg: body.quantityWastedKg,
        cost: estimatedCost ?? 0,
      },
    });

    return NextResponse.json({ record: data }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = updateWasteRecordSchema.parse(await req.json());
    const ctx = await requireRestaurantContext(body.restaurantId);

    const updates: Record<string, unknown> = {};
    if (body.menuItemId !== undefined) updates.menu_item_id = body.menuItemId;
    if (body.ingredientId !== undefined) updates.ingredient_id = body.ingredientId;
    if (body.wasteCategory !== undefined) updates.waste_category = body.wasteCategory;
    if (body.quantityWastedKg !== undefined) updates.quantity_wasted_kg = body.quantityWastedKg;
    if (body.estimatedCost !== undefined) updates.estimated_cost = body.estimatedCost;
    if (body.servingsWasted !== undefined) updates.servings_wasted = body.servingsWasted;
    if (body.mealPeriod !== undefined) updates.meal_period = body.mealPeriod;
    if (body.reasonNotes !== undefined) updates.reason_notes = body.reasonNotes;

    if (
      body.estimatedCost === undefined &&
      body.quantityWastedKg !== undefined &&
      body.ingredientId
    ) {
      const { data: ing } = await ctx.supabase
        .from("ingredients")
        .select("unit_cost")
        .eq("id", body.ingredientId)
        .eq("restaurant_id", ctx.restaurantId)
        .maybeSingle();
      if (ing) {
        updates.estimated_cost = calculateWasteCost(
          body.quantityWastedKg,
          Number(ing.unit_cost)
        );
      }
    }

    const { data, error } = await ctx.supabase
      .from("waste_records")
      .update(updates)
      .eq("id", body.id)
      .eq("restaurant_id", ctx.restaurantId)
      .is("deleted_at", null)
      .select("*, menu_items(id, name), ingredients(id, name)")
      .single();

    if (error) throw error;

    await ctx.supabase.from("audit_logs").insert({
      restaurant_id: ctx.restaurantId,
      actor_id: ctx.userId,
      action: "waste.updated",
      entity_type: "waste_records",
      entity_id: data.id,
      metadata: updates,
    });

    return NextResponse.json({ record: data });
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
      .from("waste_records")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id)
      .eq("restaurant_id", ctx.restaurantId);

    if (error) throw error;
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
