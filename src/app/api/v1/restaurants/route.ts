import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/response";
import {
  ApiAuthError,
  createServerSupabaseClient,
  requireRestaurantContext,
} from "@/lib/supabase/server";

const createRestaurantSchema = z.object({
  name: z.string().trim().min(2).max(120),
  cuisine_type: z.string().max(80).optional(),
  timezone: z.string().max(64).default("UTC"),
  currency: z.string().min(3).max(6).default("USD"),
  city: z.string().max(80).optional(),
  country: z.string().max(80).optional(),
  seating_capacity: z.number().int().min(1).max(5000).nullable().optional(),
});

const updateRestaurantSchema = z.object({
  restaurantId: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(120).optional(),
  cuisine_type: z.string().max(80).nullable().optional(),
  timezone: z.string().max(64).optional(),
  currency: z.string().min(3).max(6).optional(),
  monthly_waste_target_kg: z.number().min(1).max(100000).optional(),
  co2e_factor_kg_per_kg_waste: z.number().min(0.1).max(50).optional(),
  co2e_factor_source: z.string().max(240).optional(),
});

export async function GET() {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) throw new ApiAuthError("Authentication required.", 401);

    const [{ data: memberRows, error: queryErr }, { data: ownedRows, error: ownedErr }] =
      await Promise.all([
        supabase
          .from("restaurant_members")
          .select("role, status, restaurant_id, restaurants(*)")
          .eq("user_id", user.id)
          .eq("status", "active"),
        supabase
          .from("restaurants")
          .select("*")
          .eq("owner_id", user.id)
          .is("deleted_at", null),
      ]);

    if (queryErr) throw queryErr;
    if (ownedErr) throw ownedErr;

    const byId = new Map<string, Record<string, unknown>>();

    for (const row of memberRows || []) {
      const rest = Array.isArray(row.restaurants) ? row.restaurants[0] : row.restaurants;
      if (rest && !rest.deleted_at) {
        byId.set(rest.id, { ...rest, memberRole: row.role });
      }
    }

    for (const rest of ownedRows || []) {
      if (!byId.has(rest.id)) {
        byId.set(rest.id, { ...rest, memberRole: "owner" });
      }
    }

    const restaurants = Array.from(byId.values());
    console.log("[GET /api/v1/restaurants]", {
      userId: user.id,
      memberRowsCount: memberRows?.length ?? 0,
      ownedRowsCount: ownedRows?.length ?? 0,
      returnedCount: restaurants.length,
    });

    return NextResponse.json({ restaurants });
  } catch (err) {
    return handleApiError(err);
  }
}

async function ctxOrRpcCreate(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  user: { id: string; email?: string; user_metadata?: Record<string, unknown> },
  body: z.infer<typeof createRestaurantSchema>
) {
  const rpcRes = await supabase.rpc("create_restaurant_with_owner", {
    p_name: body.name,
    p_cuisine_type: body.cuisine_type ?? null,
    p_timezone: body.timezone,
    p_currency: body.currency,
    p_city: body.city ?? null,
    p_country: body.country ?? null,
    p_seating_capacity: body.seating_capacity ?? null,
  });

  if (
    !rpcRes.error ||
    (rpcRes.error.code !== "PGRST202" &&
      rpcRes.error.code !== "42883" &&
      !rpcRes.error.message?.includes("create_restaurant_with_owner"))
  ) {
    const normalized = Array.isArray(rpcRes.data) ? rpcRes.data[0] : rpcRes.data;
    return { data: normalized ?? null, error: rpcRes.error };
  }

  // Fallback when 0003_rpc_helpers.sql hasn't been executed yet:
  // Ensure profile exists first (if user signed up before 0001 trigger)
  const { data: existingProfile } = await supabase
    .from("profiles")
    .select("id, default_restaurant_id")
    .eq("id", user.id)
    .maybeSingle();

  if (!existingProfile) {
    const { error: profErr } = await supabase.from("profiles").upsert(
      {
        id: user.id,
        email: user.email || "",
        full_name: String(user.user_metadata?.full_name || ""),
      },
      { onConflict: "id" }
    );
    if (profErr) {
      return {
        data: null,
        error: new Error(
          `Your profile record could not be created (${profErr.message}). Please run supabase/migrations/0003_rpc_helpers.sql in the Supabase SQL Editor.`
        ),
      };
    }
  }

  const baseSlug =
    body.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "") || "restaurant";
  const slug = `${baseSlug}-${crypto.randomUUID().slice(0, 6)}`;

  const { data: restaurant, error: restErr } = await supabase
    .from("restaurants")
    .insert({
      name: body.name.trim(),
      slug,
      cuisine_type: body.cuisine_type ?? null,
      timezone: body.timezone,
      currency: body.currency,
      city: body.city ?? null,
      country: body.country ?? null,
      seating_capacity: body.seating_capacity ?? null,
      owner_id: user.id,
    })
    .select("*")
    .single();

  if (restErr || !restaurant) {
    return { data: null, error: restErr || new Error("Failed to create restaurant") };
  }

  const { error: memErr } = await supabase.from("restaurant_members").insert({
    restaurant_id: restaurant.id,
    user_id: user.id,
    role: "owner",
    status: "active",
    invited_by: user.id,
  });

  if (memErr) {
    await supabase.from("restaurants").delete().eq("id", restaurant.id);
    return { data: null, error: memErr };
  }

  if (!existingProfile?.default_restaurant_id) {
    await supabase
      .from("profiles")
      .update({ default_restaurant_id: restaurant.id })
      .eq("id", user.id);
  }

  await supabase.from("audit_logs").insert({
    restaurant_id: restaurant.id,
    actor_id: user.id,
    action: "restaurant.created",
    entity_type: "restaurants",
    entity_id: restaurant.id,
    metadata: { name: restaurant.name },
  });

  return { data: restaurant, error: null };
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) throw new ApiAuthError("Authentication required.", 401);

    const body = createRestaurantSchema.parse(await req.json());
    const { data, error: rpcErr } = await ctxOrRpcCreate(supabase, user, body);

    if (rpcErr) throw rpcErr;
    return NextResponse.json({ restaurant: data }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = updateRestaurantSchema.parse(await req.json());
    const ctx = await requireRestaurantContext(body.restaurantId, ["owner", "manager"]);
    const { restaurantId: restaurantIdInput, ...updates } = body;
    void restaurantIdInput;

    const { data, error } = await ctx.supabase
      .from("restaurants")
      .update(updates)
      .eq("id", ctx.restaurantId)
      .select("*")
      .single();

    if (error) throw error;
    return NextResponse.json({ restaurant: data });
  } catch (err) {
    return handleApiError(err);
  }
}
