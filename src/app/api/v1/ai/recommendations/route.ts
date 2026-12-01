import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/response";
import { requireRestaurantContext } from "@/lib/supabase/server";

export async function GET(req: NextRequest) {
  try {
    const restaurantId = req.nextUrl.searchParams.get("restaurantId");
    const category = req.nextUrl.searchParams.get("category");
    const ctx = await requireRestaurantContext(restaurantId);

    let recQuery = ctx.supabase
      .from("ai_recommendations")
      .select("*")
      .eq("restaurant_id", ctx.restaurantId)
      .order("created_at", { ascending: false })
      .limit(100);

    if (category) {
      recQuery = recQuery.eq("category", category);
    }

    const [{ data: recommendations, error: recErr }, { data: anomalies, error: anomErr }] =
      await Promise.all([
        recQuery,
        ctx.supabase
          .from("anomaly_events")
          .select("*")
          .eq("restaurant_id", ctx.restaurantId)
          .order("detected_at", { ascending: false })
          .limit(50),
      ]);

    if (recErr) throw recErr;
    if (anomErr) throw anomErr;

    return NextResponse.json({
      recommendations: recommendations || [],
      anomalies: anomalies || [],
    });
  } catch (err) {
    return handleApiError(err);
  }
}
