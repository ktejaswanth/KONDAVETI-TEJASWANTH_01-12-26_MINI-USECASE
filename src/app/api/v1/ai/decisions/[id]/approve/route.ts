import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/response";
import { decisionActionSchema } from "@/lib/security/validation";
import { requireRestaurantContext } from "@/lib/supabase/server";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = decisionActionSchema.parse(await req.json().catch(() => ({})));
    const ctx = await requireRestaurantContext(body.restaurantId, ["owner", "manager"]);

    const { data: existing, error: fetchErr } = await ctx.supabase
      .from("ai_recommendations")
      .select("id, status, title")
      .eq("id", id)
      .eq("restaurant_id", ctx.restaurantId)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: "Recommendation not found" }, { status: 404 });
    }

    const { data: updated, error } = await ctx.supabase
      .from("ai_recommendations")
      .update({
        status: "approved",
        reviewed_by: ctx.userId,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("restaurant_id", ctx.restaurantId)
      .select("*")
      .single();

    if (error) throw error;

    await ctx.supabase.from("ai_decision_logs").insert({
      restaurant_id: ctx.restaurantId,
      recommendation_id: id,
      action: "approved",
      actor_id: ctx.userId,
      notes: body.notes ?? null,
      previous_status: existing.status,
      new_status: "approved",
    });

    await ctx.supabase.from("audit_logs").insert({
      restaurant_id: ctx.restaurantId,
      actor_id: ctx.userId,
      action: "ai_decision.approved",
      entity_type: "ai_recommendations",
      entity_id: id,
      metadata: { title: existing.title, notes: body.notes ?? null },
    });

    return NextResponse.json({ recommendation: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
