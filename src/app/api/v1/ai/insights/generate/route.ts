import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/response";
import { generateOperationalInsights } from "@/lib/gemini/geminiInsightService";
import { generateMenuOptimizationRecommendations } from "@/lib/gemini/geminiMenuService";
import { runAnomalyDetectionMl } from "@/lib/ml/client";
import { requireRestaurantContext } from "@/lib/supabase/server";

const insightsReqSchema = z.object({
  restaurantId: z.string().uuid().optional(),
  mode: z.enum(["all", "menu", "anomalies", "cost"]).default("all"),
});

export async function POST(req: NextRequest) {
  try {
    const body = insightsReqSchema.parse(await req.json().catch(() => ({})));
    const ctx = await requireRestaurantContext(body.restaurantId);

    const createdRecommendations: unknown[] = [];
    const createdAnomalies: unknown[] = [];
    const warnings: string[] = [];

    // 1. Run Scikit-learn Isolation Forest Anomaly Detection when mode is all or anomalies
    if (body.mode === "all" || body.mode === "anomalies") {
      try {
        const [{ data: waste }, { data: meals }, { data: adjustments }] = await Promise.all([
          ctx.supabase
            .from("waste_records")
            .select("recorded_at, quantity_wasted_kg, estimated_cost")
            .eq("restaurant_id", ctx.restaurantId)
            .is("deleted_at", null)
            .limit(500),
          ctx.supabase
            .from("meal_records")
            .select("menu_item_id, service_date, quantity_prepared, quantity_sold, menu_items(name)")
            .eq("restaurant_id", ctx.restaurantId)
            .limit(500),
          ctx.supabase
            .from("stock_adjustments")
            .select("ingredient_id, previous_quantity, new_quantity, reason, created_at, ingredients(name, unit)")
            .eq("restaurant_id", ctx.restaurantId)
            .limit(200),
        ]);

        const mlAnomalies = await runAnomalyDetectionMl({
          waste_records: waste || [],
          meal_records: (meals || []).map((m) => {
            const mi = Array.isArray(m.menu_items) ? m.menu_items[0] : m.menu_items;
            return { ...m, menu_item_name: mi?.name || "Menu Item" };
          }),
          stock_adjustments: (adjustments || []).map((s) => {
            const ing = Array.isArray(s.ingredients) ? s.ingredients[0] : s.ingredients;
            return {
              ...s,
              ingredient_name: ing?.name || "Ingredient",
              unit: ing?.unit || "units",
            };
          }),
        });

        if (mlAnomalies.anomalies.length > 0) {
          const { data: insertedAnom } = await ctx.supabase
            .from("anomaly_events")
            .insert(
              mlAnomalies.anomalies.map((a) => ({
                restaurant_id: ctx.restaurantId,
                anomaly_category: a.anomaly_category,
                detected_at: a.detected_at || new Date().toISOString(),
                menu_item_id: a.menu_item_id ?? null,
                ingredient_id: a.ingredient_id ?? null,
                affected_entity_name: a.affected_entity_name,
                actual_measurement: a.actual_measurement,
                expected_baseline: a.expected_baseline,
                deviation_pct: a.deviation_pct,
                unit: a.unit,
                severity: a.severity,
                explanation: a.explanation,
                suggested_investigation: a.suggested_investigation,
              }))
            )
            .select("*");
          if (insertedAnom) createdAnomalies.push(...insertedAnom);
        }
      } catch (err) {
        warnings.push(
          `Anomaly detection ML skipped: ${err instanceof Error ? err.message : "unavailable"}`
        );
      }
    }

    // 2. Run Gemini Operational & Cost Insights
    if (body.mode === "all" || body.mode === "cost") {
      try {
        const res = await generateOperationalInsights({
          supabase: ctx.supabase,
          restaurantId: ctx.restaurantId,
          userId: ctx.userId,
        });
        if (res.recommendations.length > 0) {
          const { data: inserted } = await ctx.supabase
            .from("ai_recommendations")
            .insert(
              res.recommendations.map((r) => ({
                restaurant_id: ctx.restaurantId,
                ...r,
              }))
            )
            .select("*");
          if (inserted) createdRecommendations.push(...inserted);
        }
      } catch (err) {
        warnings.push(
          `Gemini operational insights skipped: ${err instanceof Error ? err.message : "unavailable"}`
        );
      }
    }

    // 3. Run Gemini Menu Optimization Insights
    if (body.mode === "all" || body.mode === "menu") {
      try {
        const menuRes = await generateMenuOptimizationRecommendations({
          supabase: ctx.supabase,
          restaurantId: ctx.restaurantId,
          userId: ctx.userId,
        });
        if (menuRes.recommendations.length > 0) {
          const { data: inserted } = await ctx.supabase
            .from("ai_recommendations")
            .insert(
              menuRes.recommendations.map((r) => ({
                restaurant_id: ctx.restaurantId,
                ...r,
              }))
            )
            .select("*");
          if (inserted) createdRecommendations.push(...inserted);
        }
      } catch (err) {
        warnings.push(
          `Gemini menu insights skipped: ${err instanceof Error ? err.message : "unavailable"}`
        );
      }
    }

    if (
      createdRecommendations.length === 0 &&
      createdAnomalies.length === 0 &&
      warnings.length > 0
    ) {
      return NextResponse.json(
        {
          error: "AI/ML insight services could not complete.",
          warnings,
        },
        { status: 503 }
      );
    }

    return NextResponse.json(
      {
        recommendationsCreated: createdRecommendations.length,
        anomaliesDetected: createdAnomalies.length,
        recommendations: createdRecommendations,
        anomalies: createdAnomalies,
        warnings,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
