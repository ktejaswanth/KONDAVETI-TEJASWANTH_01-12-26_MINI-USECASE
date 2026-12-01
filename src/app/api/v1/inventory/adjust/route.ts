import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/response";
import { inventoryAdjustSchema } from "@/lib/security/validation";
import { requireRestaurantContext } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  try {
    const body = inventoryAdjustSchema.parse(await req.json());
    const ctx = await requireRestaurantContext(body.restaurantId);

    const { data, error } = await ctx.supabase.rpc("adjust_inventory_stock", {
      p_restaurant_id: ctx.restaurantId,
      p_ingredient_id: body.ingredientId,
      p_new_quantity: body.newQuantity,
      p_reason: body.reason,
      p_notes: body.notes ?? null,
    });

    if (error) {
      if (error.code !== "PGRST202") throw error;

      // Fallback when 0003_rpc_helpers.sql hasn't been executed yet
      const { data: ing, error: ingErr } = await ctx.supabase
        .from("ingredients")
        .select("unit, unit_cost")
        .eq("id", body.ingredientId)
        .eq("restaurant_id", ctx.restaurantId)
        .is("deleted_at", null)
        .single();
      if (ingErr || !ing) throw ingErr || new Error("Ingredient not found");

      const { data: existingInv } = await ctx.supabase
        .from("inventory")
        .select("quantity_on_hand, last_restocked_at")
        .eq("restaurant_id", ctx.restaurantId)
        .eq("ingredient_id", body.ingredientId)
        .maybeSingle();

      const prevQty = Number(existingInv?.quantity_on_hand || 0);
      const { data: inv, error: upErr } = await ctx.supabase
        .from("inventory")
        .upsert(
          {
            restaurant_id: ctx.restaurantId,
            ingredient_id: body.ingredientId,
            quantity_on_hand: body.newQuantity,
            unit: ing.unit,
            last_restocked_at:
              body.newQuantity > prevQty
                ? new Date().toISOString()
                : existingInv?.last_restocked_at ?? null,
          },
          { onConflict: "restaurant_id,ingredient_id" }
        )
        .select("*")
        .single();
      if (upErr) throw upErr;

      await ctx.supabase.from("stock_adjustments").insert({
        restaurant_id: ctx.restaurantId,
        ingredient_id: body.ingredientId,
        previous_quantity: prevQty,
        new_quantity: body.newQuantity,
        reason: body.reason,
        notes: body.notes ?? null,
        adjusted_by: ctx.userId,
      });

      await ctx.supabase.from("inventory_transactions").insert({
        restaurant_id: ctx.restaurantId,
        ingredient_id: body.ingredientId,
        transaction_type:
          body.reason === "received_stock"
            ? "purchase"
            : body.reason === "spoilage"
              ? "waste"
              : "adjustment",
        quantity_delta: body.newQuantity - prevQty,
        quantity_after: body.newQuantity,
        unit_cost_snapshot: Number(ing.unit_cost || 0),
        reference_type: "stock_adjustment",
        notes: body.notes ?? null,
        performed_by: ctx.userId,
      });

      return NextResponse.json({ inventory: inv });
    }

    return NextResponse.json({ inventory: data });
  } catch (err) {
    return handleApiError(err);
  }
}
