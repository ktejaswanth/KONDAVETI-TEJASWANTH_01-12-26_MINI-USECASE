import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { getServerEnv } from "@/lib/env";

export type RestaurantRole =
  | "owner"
  | "manager"
  | "chef"
  | "kitchen_staff"
  | "inventory_manager";

export async function createServerSupabaseClient() {
  const env = getServerEnv();
  if (!env.supabaseUrl || !env.supabaseAnonKey) {
    throw new Error("Supabase environment variables are missing.");
  }

  const cookieStore = await cookies();

  return createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Server Component read-only cookie store; middleware handles refresh.
        }
      },
    },
  });
}

/**
 * Trusted server-only admin client.
 * ONLY call after explicit authorization checks or in isolated system workers.
 */
export function createAdminSupabaseClient() {
  const env = getServerEnv();
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is required for admin operations.");
  }
  return createSupabaseAdmin(env.supabaseUrl, env.supabaseServiceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export interface AuthRestaurantContext {
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>;
  userId: string;
  userEmail: string;
  restaurantId: string;
  restaurantName: string;
  currency: string;
  role: RestaurantRole;
}

export class ApiAuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.status = status;
  }
}

/**
 * Verifies user session via Supabase Auth and confirms active membership
 * in the requested (or default) restaurant. Enforces strict tenant isolation.
 */
export async function requireRestaurantContext(
  requestedRestaurantId?: string | null,
  allowedRoles?: RestaurantRole[]
): Promise<AuthRestaurantContext> {
  const env = getServerEnv();
  if (!env.supabaseUrl || !env.supabaseAnonKey) {
    throw new ApiAuthError("Supabase is not configured on the server.", 503);
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    throw new ApiAuthError("Authentication required.", 401);
  }

  let targetRestaurantId = requestedRestaurantId || null;

  if (!targetRestaurantId) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("default_restaurant_id")
      .eq("id", user.id)
      .maybeSingle();

    targetRestaurantId = profile?.default_restaurant_id || null;
  }

  let membershipQuery = supabase
    .from("restaurant_members")
    .select(
      `
      restaurant_id,
      role,
      status,
      restaurants!inner (
        id,
        name,
        currency,
        deleted_at
      )
    `
    )
    .eq("user_id", user.id)
    .eq("status", "active");

  if (targetRestaurantId) {
    membershipQuery = membershipQuery.eq("restaurant_id", targetRestaurantId);
  }

  const { data: memberships, error: memError } = await membershipQuery.limit(1);

  if (memError) {
    throw new ApiAuthError(`Authorization check failed: ${memError.message}`, 500);
  }

  const membership = memberships?.[0];
  if (!membership) {
    if (requestedRestaurantId) {
      throw new ApiAuthError(
        "Forbidden: you do not have active access to this restaurant.",
        403
      );
    }
    throw new ApiAuthError(
      "No active restaurant found for this account. Create or join a restaurant first.",
      404
    );
  }

  const restaurantObj = Array.isArray(membership.restaurants)
    ? membership.restaurants[0]
    : membership.restaurants;

  if (!restaurantObj || restaurantObj.deleted_at) {
    throw new ApiAuthError("Restaurant not found or archived.", 404);
  }

  const role = membership.role as RestaurantRole;
  if (allowedRoles && !allowedRoles.includes(role)) {
    throw new ApiAuthError(
      `Forbidden: requires one of roles [${allowedRoles.join(", ")}].`,
      403
    );
  }

  return {
    supabase,
    userId: user.id,
    userEmail: user.email || "",
    restaurantId: restaurantObj.id,
    restaurantName: restaurantObj.name,
    currency: restaurantObj.currency || "USD",
    role,
  };
}
