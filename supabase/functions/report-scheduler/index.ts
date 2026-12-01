// Supabase Edge Function: report-scheduler
// Computes period metrics inside PostgreSQL/RLS and queues report summaries.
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
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      { global: { headers: { Authorization: authHeader } } }
    );

    const { restaurantId, periodStart, periodEnd } = await req.json();
    if (!restaurantId || !periodStart || !periodEnd) {
      return new Response(JSON.stringify({ error: "Missing parameters" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: wasteRows, error } = await supabase
      .from("waste_records")
      .select("quantity_wasted_kg, estimated_cost, waste_category")
      .eq("restaurant_id", restaurantId)
      .is("deleted_at", null)
      .gte("recorded_at", `${periodStart}T00:00:00Z`)
      .lte("recorded_at", `${periodEnd}T23:59:59Z`);

    if (error) throw error;

    const totalKg = (wasteRows ?? []).reduce((s, r) => s + Number(r.quantity_wasted_kg || 0), 0);
    const totalCost = (wasteRows ?? []).reduce((s, r) => s + Number(r.estimated_cost || 0), 0);

    return new Response(
      JSON.stringify({
        restaurantId,
        periodStart,
        periodEnd,
        recordCount: (wasteRows ?? []).length,
        totalWasteKg: Number(totalKg.toFixed(2)),
        totalWasteCost: Number(totalCost.toFixed(2)),
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
