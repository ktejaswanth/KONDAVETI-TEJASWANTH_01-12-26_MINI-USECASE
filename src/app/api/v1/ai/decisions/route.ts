import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/response";
import { requireRestaurantContext } from "@/lib/supabase/server";

const statusUpdateSchema = z.object({
  restaurantId: z.string().uuid().optional(),
  recommendationId: z.string().uuid(),
  status: z.enum(["under_review", "completed"]),
  notes: z.string().max(1000).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const restaurantId = req.nextUrl.searchParams.get("restaurantId");
    const ctx = await requireRestaurantContext(restaurantId);

    const [{ data: recommendations, error }, { data: logs }, { data: anomalies }] =
      await Promise.all([
        ctx.supabase
          .from("ai_recommendations")
          .select("*")
          .eq("restaurant_id", ctx.restaurantId)
          .order("created_at", { ascending: false })
          .limit(100),
        ctx.supabase
          .from("ai_decision_logs")
          .select("*, profiles(full_name, email), ai_recommendations(title)")
          .eq("restaurant_id", ctx.restaurantId)
          .order("created_at", { ascending: false })
          .limit(50),
        ctx.supabase
          .from("anomaly_events")
          .select("*")
          .eq("restaurant_id", ctx.restaurantId)
          .eq("status", "open")
          .order("detected_at", { ascending: false })
          .limit(20),
      ]);

    if (error) throw error;

    return NextResponse.json({
      recommendations: recommendations || [],
      decisionLogs: logs || [],
      openAnomalies: anomalies || [],
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = statusUpdateSchema.parse(await req.json());
    const ctx = await requireRestaurantContext(body.restaurantId, ["owner", "manager", "chef"]);

    const { data: existing } = await ctx.supabase
      .from("ai_recommendations")
      .select("id, status")
      .eq("id", body.recommendationId)
      .eq("restaurant_id", ctx.restaurantId)
      .single();

    if (!existing) {
      return NextResponse.json({ error: "Recommendation not found" }, { status: 404 });
    }

    const { data: updated, error } = await ctx.supabase
      .from("ai_recommendations")
      .update({
        status: body.status,
        reviewed_by: ctx.userId,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", body.recommendationId)
      .eq("restaurant_id", ctx.restaurantId)
      .select("*")
      .single();

    if (error) throw error;

    await ctx.supabase.from("ai_decision_logs").insert({
      restaurant_id: ctx.restaurantId,
      recommendation_id: body.recommendationId,
      action: body.status === "completed" ? "marked_completed" : "marked_review",
      actor_id: ctx.userId,
      notes: body.notes ?? null,
      previous_status: existing.status,
      new_status: body.status,
    });

    return NextResponse.json({ recommendation: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
