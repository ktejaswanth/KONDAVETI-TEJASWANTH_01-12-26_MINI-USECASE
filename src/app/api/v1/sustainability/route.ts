import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/response";
import { calculateSustainabilityImpact } from "@/lib/calculations/operations";
import { requireRestaurantContext } from "@/lib/supabase/server";

export async function GET(req: NextRequest) {
  try {
    const restaurantId = req.nextUrl.searchParams.get("restaurantId");
    const ctx = await requireRestaurantContext(restaurantId);

    const monthStart = `${new Date().toISOString().slice(0, 7)}-01`;

    const [{ data: restaurant }, { data: monthWaste }, { data: history }] =
      await Promise.all([
        ctx.supabase
          .from("restaurants")
          .select(
            "monthly_waste_target_kg, co2e_factor_kg_per_kg_waste, co2e_factor_source, co2e_factor_updated_at"
          )
          .eq("id", ctx.restaurantId)
          .single(),
        ctx.supabase
          .from("waste_records")
          .select("quantity_wasted_kg")
          .eq("restaurant_id", ctx.restaurantId)
          .is("deleted_at", null)
          .gte("recorded_at", `${monthStart}T00:00:00.000Z`),
        ctx.supabase
          .from("sustainability_metrics")
          .select("*")
          .eq("restaurant_id", ctx.restaurantId)
          .order("metric_month", { ascending: true })
          .limit(12),
      ]);

    const actualWasteKg = Number(
      (monthWaste || []).reduce((s, r) => s + Number(r.quantity_wasted_kg || 0), 0).toFixed(3)
    );
    const targetKg = Number(restaurant?.monthly_waste_target_kg || 150);
    const factor = Number(restaurant?.co2e_factor_kg_per_kg_waste || 2.5);

    const currentImpact = calculateSustainabilityImpact({
      baselineWasteKg: targetKg,
      actualWasteKg,
      co2eFactorKgPerKgWaste: factor,
    });

    return NextResponse.json({
      currentMonth: monthStart,
      measuredWasteKg: actualWasteKg,
      monthlyTargetKg: targetKg,
      conversionFactor: {
        co2eKgPerKgWaste: factor,
        source: restaurant?.co2e_factor_source,
        updatedAt: restaurant?.co2e_factor_updated_at,
      },
      estimatedImpact: currentImpact,
      history: history || [],
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const ctx = await requireRestaurantContext(body.restaurantId);
    const monthStart = `${new Date().toISOString().slice(0, 7)}-01`;

    const [{ data: restaurant }, { data: monthWaste }] = await Promise.all([
      ctx.supabase
        .from("restaurants")
        .select(
          "monthly_waste_target_kg, co2e_factor_kg_per_kg_waste, co2e_factor_source"
        )
        .eq("id", ctx.restaurantId)
        .single(),
      ctx.supabase
        .from("waste_records")
        .select("quantity_wasted_kg")
        .eq("restaurant_id", ctx.restaurantId)
        .is("deleted_at", null)
        .gte("recorded_at", `${monthStart}T00:00:00.000Z`),
    ]);

    const actualWasteKg = Number(
      (monthWaste || [])
        .reduce((s, r) => s + Number(r.quantity_wasted_kg || 0), 0)
        .toFixed(3)
    );
    const targetKg = Number(restaurant?.monthly_waste_target_kg || 150);
    const factor = Number(restaurant?.co2e_factor_kg_per_kg_waste || 2.5);
    const impact = calculateSustainabilityImpact({
      baselineWasteKg: targetKg,
      actualWasteKg,
      co2eFactorKgPerKgWaste: factor,
    });

    const { data, error } = await ctx.supabase
      .from("sustainability_metrics")
      .upsert(
        {
          restaurant_id: ctx.restaurantId,
          metric_month: monthStart,
          total_waste_kg: actualWasteKg,
          baseline_waste_kg: targetKg,
          food_saved_kg: impact.foodSavedKg,
          estimated_co2e_avoided_kg: impact.estimatedCo2eAvoidedKg,
          estimated_water_saved_liters: impact.estimatedWaterSavedLiters,
          target_waste_kg: targetKg,
          conversion_factor_co2e: factor,
          conversion_factor_source:
            restaurant?.co2e_factor_source || "EPA WARM / FAO Food Wastage Footprint",
          is_estimated: true,
        },
        { onConflict: "restaurant_id,metric_month" }
      )
      .select("*")
      .single();

    if (error) throw error;
    return NextResponse.json({ snapshot: data }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
