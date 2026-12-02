import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { executeApprovedAnalyticsTool } from "@/lib/gemini/tools";
import { GET as getHealth } from "@/app/api/v1/health/route";

function createMockSupabaseForTools(restaurantId: string) {
  const filters: Array<{ table: string; col: string; val: unknown }> = [];

  const mockTables: Record<string, unknown[]> = {
    waste_records: [
      {
        id: "w1",
        waste_category: "plate_leftover",
        quantity_wasted_kg: 4.5,
        estimated_cost: 28.5,
        servings_wasted: 6,
        meal_period: "dinner",
        recorded_at: new Date().toISOString(),
        reason_notes: "Large portions",
        menu_items: { name: "Chicken Biryani" },
      },
      {
        id: "w2",
        waste_category: "prep_trim",
        quantity_wasted_kg: 1.5,
        estimated_cost: 6.0,
        servings_wasted: null,
        meal_period: "lunch",
        recorded_at: new Date().toISOString(),
        reason_notes: "Vegetable trim",
        menu_items: { name: "Veg Biryani" },
      },
    ],
    inventory: [
      {
        id: "inv1",
        quantity_on_hand: 5,
        incoming_order_quantity: 0,
        unit: "kg",
        nearest_expiry_date: "2026-12-03",
        ingredients: {
          id: "ing1",
          name: "Chicken Breast",
          category: "protein",
          unit_cost: 7.4,
          par_level: 30,
          safety_stock: 15,
          deleted_at: null,
        },
      },
    ],
    meal_records: [
      { quantity_sold: 100, revenue_total: 1650 },
    ],
  };

  function makeBuilder(table: string) {
    const chain = {
      select: () => chain,
      eq: (col: string, val: unknown) => {
        filters.push({ table, col, val });
        return chain;
      },
      is: () => chain,
      gte: () => chain,
      lte: () => chain,
      order: () => chain,
      limit: () => chain,
      single: async () => ({
        data: {
          monthly_waste_target_kg: 150,
          co2e_factor_kg_per_kg_waste: 2.5,
          co2e_factor_source: "EPA WARM",
        },
        error: null,
      }),
      maybeSingle: async () => ({ data: null, error: null }),
      then: (resolve: (v: { data: unknown[]; error: null }) => void) =>
        resolve({ data: mockTables[table] || [], error: null }),
    };
    return chain;
  }

  return {
    filters,
    supabase: {
      from: (table: string) => makeBuilder(table),
    } as unknown as SupabaseClient,
    expectedRestaurantId: restaurantId,
  };
}

describe("End-to-End Tool Grounding & Health Checks", () => {
  it("executes get_waste_summary scoped strictly to restaurantId and computes real totals", async () => {
    const restId = "11111111-1111-4111-8111-111111111111";
    const mock = createMockSupabaseForTools(restId);

    const res = await executeApprovedAnalyticsTool(
      "get_waste_summary",
      { days: 7 },
      { supabase: mock.supabase, restaurantId: restId }
    );

    expect(res.totalWasteKg).toBe(6);
    expect(res.totalWasteCost).toBe(34.5);
    expect(res.recordCount).toBe(2);
    expect(mock.filters.some((f) => f.col === "restaurant_id" && f.val === restId)).toBe(true);
  });

  it("executes get_inventory_status and flags low stock accurately", async () => {
    const restId = "11111111-1111-4111-8111-111111111111";
    const mock = createMockSupabaseForTools(restId);

    const res = await executeApprovedAnalyticsTool(
      "get_inventory_status",
      {},
      { supabase: mock.supabase, restaurantId: restId }
    );

    expect(res.totalIngredientsTracked).toBe(1);
    expect(res.lowOrCriticalCount).toBe(1);
  });

  it("blocks unapproved/arbitrary tool calls from Gemini", async () => {
    const restId = "11111111-1111-4111-8111-111111111111";
    const mock = createMockSupabaseForTools(restId);

    const res = await executeApprovedAnalyticsTool(
      "execute_raw_sql",
      { query: "DROP TABLE waste_records" },
      { supabase: mock.supabase, restaurantId: restId }
    );

    expect(res.error).toMatch(/not permitted/i);
  });

  it("returns public health status without leaking secret values", async () => {
    const res = await getHealth();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.version).toBe("v1");
    expect(JSON.stringify(json)).not.toContain("GEMINI_API_KEY");
    expect(JSON.stringify(json)).not.toContain("Ab8RN6");
  });
});
