import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/response";
import { requireRestaurantContext } from "@/lib/supabase/server";

export async function GET(req: NextRequest) {
  try {
    const restaurantId = req.nextUrl.searchParams.get("restaurantId");
    const ctx = await requireRestaurantContext(restaurantId);

    const [{ data: forecasts, error }, { data: historicalMeals }] = await Promise.all([
      ctx.supabase
        .from("demand_forecasts")
        .select(
          "*, forecast_results(id, menu_item_id, forecast_date, predicted_servings, lower_bound_servings, upper_bound_servings, confidence_score, menu_items(id, name))"
        )
        .eq("restaurant_id", ctx.restaurantId)
        .order("created_at", { ascending: false })
        .limit(5),
      ctx.supabase
        .from("meal_records")
        .select("service_date, quantity_sold, menu_item_id, menu_items(name)")
        .eq("restaurant_id", ctx.restaurantId)
        .order("service_date", { ascending: true })
        .limit(1000),
    ]);

    if (error) throw error;

    return NextResponse.json({
      forecasts: forecasts || [],
      historicalMeals: historicalMeals || [],
    });
  } catch (err) {
    return handleApiError(err);
  }
}
