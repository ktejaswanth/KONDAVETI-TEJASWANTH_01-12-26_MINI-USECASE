import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/response";
import { ApiAuthError, createServerSupabaseClient } from "@/lib/supabase/server";

const updateProfileSchema = z.object({
  full_name: z.string().min(1).max(120).optional(),
  phone: z.string().max(40).nullable().optional(),
  default_restaurant_id: z.string().uuid().nullable().optional(),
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

    return NextResponse.json({
      profile: profile || { id: user.id, email: user.email, full_name: "" },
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
    const { data, error: updateErr } = await supabase
      .from("profiles")
      .update(body)
      .eq("id", user.id)
      .select("*")
      .single();

    if (updateErr) throw updateErr;
    return NextResponse.json({ profile: data });
  } catch (err) {
    return handleApiError(err);
  }
}
