import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/response";
import { requireRestaurantContext } from "@/lib/supabase/server";

const addMemberSchema = z.object({
  restaurantId: z.string().uuid().optional(),
  email: z.string().email(),
  role: z.enum(["owner", "manager", "chef", "kitchen_staff", "inventory_manager"]),
});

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

export async function POST(req: NextRequest) {
  try {
    const body = addMemberSchema.parse(await req.json());
    const ctx = await requireRestaurantContext(body.restaurantId, ["owner", "manager"]);

    const { data: profile } = await ctx.supabase
      .from("profiles")
      .select("id, email, full_name")
      .ilike("email", body.email.trim())
      .maybeSingle();

    if (!profile) {
      return NextResponse.json(
        {
          error:
            "No registered TrayTrack user found with that email. Ask them to register first so they can be added securely.",
        },
        { status: 404 }
      );
    }

    const { data: member, error } = await ctx.supabase
      .from("restaurant_members")
      .upsert(
        {
          restaurant_id: ctx.restaurantId,
          user_id: profile.id,
          role: body.role,
          status: "active",
          invited_by: ctx.userId,
        },
        { onConflict: "restaurant_id,user_id" }
      )
      .select("id, role, status, created_at, profiles(id, email, full_name)")
      .single();

    if (error) throw error;

    await ctx.supabase.from("audit_logs").insert({
      restaurant_id: ctx.restaurantId,
      actor_id: ctx.userId,
      action: "team.member_added",
      entity_type: "restaurant_members",
      entity_id: member.id,
      metadata: { email: profile.email, role: body.role },
    });

    return NextResponse.json({ member }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const memberId = req.nextUrl.searchParams.get("memberId");
    const restaurantId = req.nextUrl.searchParams.get("restaurantId");
    if (!memberId) {
      return NextResponse.json({ error: "memberId is required" }, { status: 400 });
    }
    const ctx = await requireRestaurantContext(restaurantId, ["owner", "manager"]);

    const { data: target } = await ctx.supabase
      .from("restaurant_members")
      .select("id, user_id, role")
      .eq("id", memberId)
      .eq("restaurant_id", ctx.restaurantId)
      .single();

    if (!target) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }

    if (target.user_id === ctx.userId) {
      return NextResponse.json(
        { error: "You cannot remove your own active membership." },
        { status: 400 }
      );
    }

    const { error } = await ctx.supabase
      .from("restaurant_members")
      .delete()
      .eq("id", memberId)
      .eq("restaurant_id", ctx.restaurantId);

    if (error) throw error;
    return NextResponse.json({ deleted: true });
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
