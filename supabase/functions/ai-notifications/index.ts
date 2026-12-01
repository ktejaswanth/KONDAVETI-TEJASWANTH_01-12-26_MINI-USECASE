// Supabase Edge Function: ai-notifications
// Evaluates low-stock inventory and creates tenant-scoped notifications with auth verification.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing Authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: userErr } = await supabase.auth.getUser();
    if (userErr || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { restaurantId } = await req.json();
    if (!restaurantId) {
      return new Response(JSON.stringify({ error: "restaurantId is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // RLS guarantees user can only read inventory for their authorized restaurant
    const { data: invRows, error: invErr } = await supabase
      .from("inventory")
      .select("id, quantity_on_hand, unit, nearest_expiry_date, ingredients(name, safety_stock)")
      .eq("restaurant_id", restaurantId);

    if (invErr) throw invErr;

    const alerts: Array<{
      restaurant_id: string;
      type: string;
      severity: string;
      title: string;
      message: string;
      action_url: string;
    }> = [];

    for (const row of invRows ?? []) {
      const ing = Array.isArray(row.ingredients) ? row.ingredients[0] : row.ingredients;
      if (!ing) continue;
      const qty = Number(row.quantity_on_hand ?? 0);
      const safety = Number(ing.safety_stock ?? 0);

      if (qty <= 0 || qty < safety) {
        alerts.push({
          restaurant_id: restaurantId,
          type: "inventory_alert",
          severity: qty <= 0 ? "critical" : "warning",
          title: `${qty <= 0 ? "Out of Stock" : "Low Stock"}: ${ing.name}`,
          message: `Current stock is ${qty} ${row.unit} (safety stock: ${safety} ${row.unit}). Review replenishment plan.`,
          action_url: "/inventory",
        });
      }
    }

    if (alerts.length > 0) {
      await supabase.from("notifications").insert(alerts);
    }

    return new Response(JSON.stringify({ created: alerts.length, alerts }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
