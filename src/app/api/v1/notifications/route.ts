import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/response";
import { requireRestaurantContext } from "@/lib/supabase/server";

const markReadSchema = z.object({
  restaurantId: z.string().uuid().optional(),
  notificationId: z.string().uuid().optional(),
  markAll: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const restaurantId = req.nextUrl.searchParams.get("restaurantId");
    const ctx = await requireRestaurantContext(restaurantId);

    const { data, error } = await ctx.supabase
      .from("notifications")
      .select("*")
      .eq("restaurant_id", ctx.restaurantId)
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) throw error;
    return NextResponse.json({ notifications: data || [] });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = markReadSchema.parse(await req.json());
    const ctx = await requireRestaurantContext(body.restaurantId);

    let query = ctx.supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("restaurant_id", ctx.restaurantId);

    if (!body.markAll && body.notificationId) {
      query = query.eq("id", body.notificationId);
    }

    const { error } = await query;
    if (error) throw error;

    return NextResponse.json({ updated: true });
  } catch (err) {
    return handleApiError(err);
  }
}
