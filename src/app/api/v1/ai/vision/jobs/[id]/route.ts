import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/response";
import { requireRestaurantContext } from "@/lib/supabase/server";

const verifyVisionSchema = z.object({
  restaurantId: z.string().uuid().optional(),
  imageId: z.string().uuid(),
  menuItemId: z.string().uuid().nullable().optional(),
  wasteCategory: z.enum([
    "plate_leftover",
    "prep_trim",
    "spoilage",
    "overproduction",
    "burnt_or_damaged",
    "expired",
  ]),
  verifiedWeightKg: z.number().positive().max(10000),
  estimatedCost: z.number().min(0).default(0),
  mealPeriod: z.enum(["breakfast", "lunch", "dinner", "all_day"]).default("all_day"),
  reasonNotes: z.string().max(1000).optional(),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const restaurantId = req.nextUrl.searchParams.get("restaurantId");
    const ctx = await requireRestaurantContext(restaurantId);

    const { data: job, error } = await ctx.supabase
      .from("ai_analysis_jobs")
      .select("*")
      .eq("id", id)
      .eq("restaurant_id", ctx.restaurantId)
      .single();

    if (error || !job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    return NextResponse.json({ job });
  } catch (err) {
    return handleApiError(err);
  }
}

/**
 * Staff human-in-the-loop verification: confirms the waste image estimate
 * and creates a verified waste_records entry.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = verifyVisionSchema.parse(await req.json());
    const ctx = await requireRestaurantContext(body.restaurantId);

    const { error: imgErr } = await ctx.supabase
      .from("waste_images")
      .update({
        requires_human_verification: false,
        verified_by: ctx.userId,
        verified_at: new Date().toISOString(),
        estimated_weight_grams: Math.round(body.verifiedWeightKg * 1000),
      })
      .eq("id", body.imageId || id)
      .eq("restaurant_id", ctx.restaurantId);

    if (imgErr) throw imgErr;

    const { data: wasteRecord, error: wasteErr } = await ctx.supabase
      .from("waste_records")
      .insert({
        restaurant_id: ctx.restaurantId,
        menu_item_id: body.menuItemId ?? null,
        waste_image_id: body.imageId || id,
        waste_category: body.wasteCategory,
        quantity_wasted_kg: body.verifiedWeightKg,
        estimated_cost: body.estimatedCost,
        meal_period: body.mealPeriod,
        reason_notes: body.reasonNotes ?? "Verified from AI Vision scan",
        source: "ai_vision_verified",
        recorded_by: ctx.userId,
      })
      .select("*")
      .single();

    if (wasteErr) throw wasteErr;

    return NextResponse.json({ verified: true, wasteRecord }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
