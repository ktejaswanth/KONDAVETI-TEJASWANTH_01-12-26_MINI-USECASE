import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/response";
import { requireRestaurantContext } from "@/lib/supabase/server";

const updateMemberSchema = z.object({
  restaurantId: z.string().uuid().optional(),
  memberId: z.string().uuid(),
  role: z.enum(["owner", "manager", "chef", "kitchen_staff", "inventory_manager"]),
  status: z.enum(["active", "invited", "suspended"]).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const restaurantId = req.nextUrl.searchParams.get("restaurantId");
    const ctx = await requireRestaurantContext(restaurantId);

    const { data, error } = await ctx.supabase
      .from("restaurant_members")
      .select("id, role, status, created_at, profiles(id, email, full_name)")
      .eq("restaurant_id", ctx.restaurantId)
      .order("created_at", { ascending: true });

    if (error) throw error;
    return NextResponse.json({ members: data || [] });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = updateMemberSchema.parse(await req.json());
    const ctx = await requireRestaurantContext(body.restaurantId, ["owner", "manager"]);

    const { data, error } = await ctx.supabase
      .from("restaurant_members")
      .update({ role: body.role, ...(body.status ? { status: body.status } : {}) })
      .eq("id", body.memberId)
      .eq("restaurant_id", ctx.restaurantId)
      .select("*")
      .single();

    if (error) throw error;

    await ctx.supabase.from("audit_logs").insert({
      restaurant_id: ctx.restaurantId,
      actor_id: ctx.userId,
      action: "team.member_updated",
      entity_type: "restaurant_members",
      entity_id: body.memberId,
      metadata: { role: body.role, status: body.status },
    });

    return NextResponse.json({ member: data });
  } catch (err) {
    return handleApiError(err);
  }
}
