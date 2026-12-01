import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/response";
import { calculateSustainabilityImpact } from "@/lib/calculations/operations";
import { generateReportSummary } from "@/lib/gemini/geminiReportService";
import { reportGenerateSchema } from "@/lib/security/validation";
import { requireRestaurantContext } from "@/lib/supabase/server";

const REPORT_TITLES: Record<string, string> = {
  daily_waste: "Daily Food Waste Report",
  weekly_waste: "Weekly Food Waste Report",
  monthly_waste: "Monthly Food Waste Report",
  ingredient_usage: "Ingredient Consumption & Usage Report",
  inventory: "Inventory Health & Replenishment Report",
  menu_performance: "Menu Performance & Waste Margin Report",
  financial_loss: "Financial Waste Loss Analysis Report",
  sustainability: "Sustainability & CO2e Avoidance Report",
};

export async function POST(req: NextRequest) {
  try {
    const body = reportGenerateSchema.parse(await req.json());
    const ctx = await requireRestaurantContext(body.restaurantId);

    const startIso = `${body.periodStart}T00:00:00.000Z`;
    const endIso = `${body.periodEnd}T23:59:59.999Z`;

    const [{ data: restaurant }, { data: wasteRows }, { data: mealRows }, { data: invRows }] =
      await Promise.all([
        ctx.supabase
          .from("restaurants")
          .select("monthly_waste_target_kg, co2e_factor_kg_per_kg_waste, currency")
          .eq("id", ctx.restaurantId)
          .single(),
        ctx.supabase
          .from("waste_records")
          .select("waste_category, quantity_wasted_kg, estimated_cost, recorded_at, menu_items(name)")
          .eq("restaurant_id", ctx.restaurantId)
          .is("deleted_at", null)
          .gte("recorded_at", startIso)
          .lte("recorded_at", endIso),
        ctx.supabase
          .from("meal_records")
          .select("quantity_prepared, quantity_sold, revenue_total, menu_items(name)")
          .eq("restaurant_id", ctx.restaurantId)
          .gte("service_date", body.periodStart)
          .lte("service_date", body.periodEnd),
        ctx.supabase
          .from("inventory")
          .select("quantity_on_hand, unit, ingredients(name, safety_stock, unit_cost)")
          .eq("restaurant_id", ctx.restaurantId),
      ]);

    const totalWasteKg = Number(
      (wasteRows || []).reduce((s, r) => s + Number(r.quantity_wasted_kg || 0), 0).toFixed(2)
    );
    const totalWasteCost = Number(
      (wasteRows || []).reduce((s, r) => s + Number(r.estimated_cost || 0), 0).toFixed(2)
    );
    const totalMealsSold = (mealRows || []).reduce((s, m) => s + Number(m.quantity_sold || 0), 0);
    const totalMealsPrepared = (mealRows || []).reduce(
      (s, m) => s + Number(m.quantity_prepared || 0),
      0
    );
    const totalRevenue = Number(
      (mealRows || []).reduce((s, m) => s + Number(m.revenue_total || 0), 0).toFixed(2)
    );

    const byCategory: Record<string, number> = {};
    for (const r of wasteRows || []) {
      byCategory[r.waste_category] = Number(
        ((byCategory[r.waste_category] || 0) + Number(r.quantity_wasted_kg || 0)).toFixed(2)
      );
    }

    const sustainability = calculateSustainabilityImpact({
      baselineWasteKg: Number(restaurant?.monthly_waste_target_kg || 150),
      actualWasteKg: totalWasteKg,
      co2eFactorKgPerKgWaste: Number(restaurant?.co2e_factor_kg_per_kg_waste || 2.5),
    });

    const computedMetrics: Record<string, unknown> = {
      currency: restaurant?.currency || "USD",
      wasteEventCount: (wasteRows || []).length,
      totalWasteKg,
      totalWasteCost,
      wasteByCategoryKg: byCategory,
      totalMealsPrepared,
      totalMealsSold,
      totalRevenue,
      trackedInventoryItems: (invRows || []).length,
      sustainability,
    };

    let aiSummary =
      "Report metrics compiled from Supabase PostgreSQL. Configure GEMINI_API_KEY for AI executive narratives.";
    let recommendations: Array<{ title: string; action: string; priority: string }> = [];

    try {
      const narrativeRes = await generateReportSummary({
        restaurantId: ctx.restaurantId,
        userId: ctx.userId,
        reportType: body.reportType,
        periodStart: body.periodStart,
        periodEnd: body.periodEnd,
        computedMetrics,
      });
      aiSummary = `${narrativeRes.narrative.executiveSummary}\n\nKey Findings:\n${narrativeRes.narrative.keyFindings
        .map((f) => `• ${f}`)
        .join("\n")}`;
      recommendations = narrativeRes.narrative.recommendations;
    } catch {
      // Keep verified numeric report even if Gemini is unconfigured or throttled
    }

    const title = `${REPORT_TITLES[body.reportType] || body.reportType} (${body.periodStart} to ${body.periodEnd})`;

    const { data: report, error } = await ctx.supabase
      .from("reports")
      .insert({
        restaurant_id: ctx.restaurantId,
        report_type: body.reportType,
        title,
        period_start: body.periodStart,
        period_end: body.periodEnd,
        metrics: computedMetrics,
        ai_summary: aiSummary,
        recommendations,
        generated_by: ctx.userId,
      })
      .select("*")
      .single();

    if (error) throw error;
    return NextResponse.json({ report }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
