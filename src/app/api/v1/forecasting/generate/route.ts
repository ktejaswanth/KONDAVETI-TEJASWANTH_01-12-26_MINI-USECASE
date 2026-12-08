import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/response";
import { explainForecastWithGemini } from "@/lib/gemini/geminiRecommendationService";
import { runDemandForecastMl } from "@/lib/ml/client";
import { forecastGenerateSchema } from "@/lib/security/validation";
import { requireRestaurantContext } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  try {
    const body = forecastGenerateSchema.parse(await req.json());
    const ctx = await requireRestaurantContext(body.restaurantId);

    const [{ data: mealRecords }, { data: menuItems }] = await Promise.all([
      ctx.supabase
        .from("meal_records")
        .select("menu_item_id, service_date, quantity_sold, is_holiday")
        .eq("restaurant_id", ctx.restaurantId)
        .order("service_date", { ascending: true })
        .limit(5000),
      ctx.supabase
        .from("menu_items")
        .select("id, name")
        .eq("restaurant_id", ctx.restaurantId)
        .eq("is_active", true)
        .is("deleted_at", null),
    ]);

    const { data: forecastHeader, error: insertErr } = await ctx.supabase
      .from("demand_forecasts")
      .insert({
        restaurant_id: ctx.restaurantId,
        horizon_days: body.horizonDays,
        status: "processing",
        generated_by: ctx.userId,
      })
      .select("*")
      .single();

    if (insertErr) throw insertErr;

    try {
      const mlRes = await runDemandForecastMl({
        horizon_days: body.horizonDays,
        meal_records: mealRecords || [],
        menu_items: menuItems || [],
      });

      if (mlRes.predictions.length > 0) {
        const rows = mlRes.predictions.map((p) => ({
          restaurant_id: ctx.restaurantId,
          demand_forecast_id: forecastHeader.id,
          menu_item_id: p.menu_item_id,
          forecast_date: p.forecast_date,
          predicted_servings: p.predicted_servings,
          lower_bound_servings: p.lower_bound_servings,
          upper_bound_servings: p.upper_bound_servings,
          confidence_score: p.confidence_score,
        }));
        const { error: resErr } = await ctx.supabase
          .from("forecast_results")
          .insert(rows);
        if (resErr) throw resErr;
      }

      let aiSummary: string | null = null;
      try {
        aiSummary = await explainForecastWithGemini({
          restaurantId: ctx.restaurantId,
          userId: ctx.userId,
          horizonDays: body.horizonDays,
          insufficientData: mlRes.insufficient_data,
          metrics: mlRes.model_metrics,
          predictionsSample: mlRes.predictions,
        });
      } catch {
        aiSummary = mlRes.insufficient_data
          ? "Insufficient historical meal data for high-confidence ML forecasting. Continue recording daily meal counts."
          : mlRes.model_name.startsWith("xgboost")
            ? "XGBoost demand forecast completed. Configure GEMINI_API_KEY to generate natural-language management summaries."
            : "Demand forecast completed with the built-in seasonal model (day-of-week pattern and recent trend).";
      }

      const { data: completed } = await ctx.supabase
        .from("demand_forecasts")
        .update({
          model_name: mlRes.model_name,
          model_metrics: mlRes.model_metrics,
          insufficient_data: mlRes.insufficient_data,
          data_points_used: mlRes.data_points_used,
          ai_summary: aiSummary,
          status: "completed",
        })
        .eq("id", forecastHeader.id)
        .select("*, forecast_results(*, menu_items(id, name))")
        .single();

      return NextResponse.json({ forecast: completed }, { status: 201 });
    } catch (mlErr) {
      await ctx.supabase
        .from("demand_forecasts")
        .update({
          status: "failed",
          ai_summary: mlErr instanceof Error ? mlErr.message : "ML forecasting failed",
        })
        .eq("id", forecastHeader.id);
      throw mlErr;
    }
  } catch (err) {
    return handleApiError(err);
  }
}
