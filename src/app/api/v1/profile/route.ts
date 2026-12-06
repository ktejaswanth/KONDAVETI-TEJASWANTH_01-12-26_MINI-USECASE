import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/response";
import { ApiAuthError, createServerSupabaseClient } from "@/lib/supabase/server";

const updateProfileSchema = z.object({
  full_name: z.string().min(1).max(120).optional(),
  phone: z.string().max(40).nullable().optional(),
  default_restaurant_id: z.string().uuid().nullable().optional(),
  tour_completed: z.boolean().optional(),
  preferred_language: z.enum(["en", "te", "hi"]).optional(),
});

export async function GET() {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      throw new ApiAuthError("Authentication required.", 401);
    }

    const { data: profile, error: profErr } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();

    if (profErr) throw profErr;

    const { data: memberships } = await supabase
      .from("restaurant_members")
      .select("restaurant_id, role, status, restaurants(id, name, currency, timezone)")
      .eq("user_id", user.id)
      .eq("status", "active");

    const metaTour = user.user_metadata?.traytrack_tour_completed;
    const tourCompleted =
      typeof metaTour === "boolean"
        ? metaTour
        : Boolean((profile as { tour_completed?: boolean } | null)?.tour_completed);

    return NextResponse.json({
      profile: {
        ...(profile || { id: user.id, email: user.email, full_name: "" }),
        tour_completed: tourCompleted,
        preferred_language: user.user_metadata?.preferred_language ?? null,
      },
      memberships: memberships || [],
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) throw new ApiAuthError("Authentication required.", 401);

    const body = updateProfileSchema.parse(await req.json());
    const { tour_completed, preferred_language, ...profileUpdates } = body;

    // Tour progress and guide language live in auth metadata (no schema migration needed)
    const metaUpdates: Record<string, unknown> = {};
    if (typeof tour_completed === "boolean") metaUpdates.traytrack_tour_completed = tour_completed;
    if (preferred_language) metaUpdates.preferred_language = preferred_language;
    if (Object.keys(metaUpdates).length > 0) {
      await supabase.auth.updateUser({ data: metaUpdates });
    }

    let updatedProfile: Record<string, unknown> | null = null;
    if (Object.keys(profileUpdates).length > 0) {
      const { data, error: updateErr } = await supabase
        .from("profiles")
        .update(profileUpdates)
        .eq("id", user.id)
        .select("*")
        .single();

      if (updateErr) throw updateErr;
      updatedProfile = data as Record<string, unknown>;
    } else {
      const { data } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();
      updatedProfile = (data as Record<string, unknown> | null) || {
        id: user.id,
        email: user.email,
        full_name: "",
      };
    }

    // Best-effort sync to profiles.tour_completed if column migration has been applied
    if (typeof tour_completed === "boolean") {
      await supabase
        .from("profiles")
        .update({ tour_completed })
        .eq("id", user.id);
    }

    const effectiveTour =
      typeof tour_completed === "boolean"
        ? tour_completed
        : Boolean(user.user_metadata?.traytrack_tour_completed);

    return NextResponse.json({
      profile: {
        ...updatedProfile,
        tour_completed: effectiveTour,
        preferred_language: preferred_language ?? user.user_metadata?.preferred_language ?? null,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
