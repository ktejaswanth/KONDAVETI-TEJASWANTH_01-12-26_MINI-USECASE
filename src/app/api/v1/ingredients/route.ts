import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/response";
import { requireRestaurantContext } from "@/lib/supabase/server";

const ingredientSchema = z.object({
  restaurantId: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(120),
  category: z.string().max(60).default("general"),
  unit: z.enum(["kg", "g", "l", "ml", "pcs", "bunch", "pack"]),
  unitCost: z.number().min(0),
  parLevel: z.number().min(0).default(0),
  safetyStock: z.number().min(0).default(0),
  shelfLifeDays: z.number().int().positive().nullable().optional(),
  storageType: z.enum(["dry", "chilled", "frozen", "ambient"]).default("dry"),
  supplierName: z.string().max(120).optional(),
  initialQuantity: z.number().min(0).default(0),
});

export async function GET(req: NextRequest) {
  try {
    const restaurantId = req.nextUrl.searchParams.get("restaurantId");
    const ctx = await requireRestaurantContext(restaurantId);

    const { data, error } = await ctx.supabase
      .from("ingredients")
      .select("*, inventory(quantity_on_hand, incoming_order_quantity, nearest_expiry_date)")
      .eq("restaurant_id", ctx.restaurantId)
      .is("deleted_at", null)
      .order("name", { ascending: true });

    if (error) throw error;
    return NextResponse.json({ ingredients: data || [] });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = ingredientSchema.parse(await req.json());
    const ctx = await requireRestaurantContext(body.restaurantId);

    const { data: ing, error } = await ctx.supabase
      .from("ingredients")
      .insert({
        restaurant_id: ctx.restaurantId,
        name: body.name,
        category: body.category,
        unit: body.unit,
        unit_cost: body.unitCost,
        par_level: body.parLevel,
        safety_stock: body.safetyStock,
        shelf_life_days: body.shelfLifeDays ?? null,
        storage_type: body.storageType,
        supplier_name: body.supplierName ?? null,
      })
      .select("*")
      .single();

    if (error) throw error;

    await ctx.supabase.from("inventory").insert({
      restaurant_id: ctx.restaurantId,
      ingredient_id: ing.id,
      quantity_on_hand: body.initialQuantity,
      unit: body.unit,
    });

    return NextResponse.json({ ingredient: ing }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

const updateIngredientSchema = ingredientSchema.partial().extend({
  id: z.string().uuid(),
});

export async function PATCH(req: NextRequest) {
  try {
    const body = updateIngredientSchema.parse(await req.json());
    const ctx = await requireRestaurantContext(body.restaurantId, [
      "owner",
      "manager",
      "inventory_manager",
    ]);

    const updates: Record<string, unknown> = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.category !== undefined) updates.category = body.category;
    if (body.unit !== undefined) updates.unit = body.unit;
    if (body.unitCost !== undefined) updates.unit_cost = body.unitCost;
    if (body.parLevel !== undefined) updates.par_level = body.parLevel;
    if (body.safetyStock !== undefined) updates.safety_stock = body.safetyStock;
    if (body.shelfLifeDays !== undefined) updates.shelf_life_days = body.shelfLifeDays;
    if (body.storageType !== undefined) updates.storage_type = body.storageType;
    if (body.supplierName !== undefined) updates.supplier_name = body.supplierName;

    const { data, error } = await ctx.supabase
      .from("ingredients")
      .update(updates)
      .eq("id", body.id)
      .eq("restaurant_id", ctx.restaurantId)
      .is("deleted_at", null)
      .select("*")
      .single();

    if (error) throw error;
    return NextResponse.json({ ingredient: data });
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
    const ctx = await requireRestaurantContext(restaurantId, [
      "owner",
      "manager",
      "inventory_manager",
    ]);

    const { error } = await ctx.supabase
      .from("ingredients")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id)
      .eq("restaurant_id", ctx.restaurantId);

    if (error) throw error;
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
