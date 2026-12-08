import { afterEach, describe, expect, it, vi } from "vitest";
import { detectAnomaliesBuiltin, forecastDemandBuiltin, optimizePrepBuiltin } from "@/lib/ml/fallback";

function mealHistory(days: number) {
  const rows: Array<Record<string, unknown>> = [];
  const start = Date.UTC(2026, 9, 1);
  for (let d = 0; d < days; d++) {
    const date = new Date(start + d * 86_400_000);
    const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
    rows.push({
      menu_item_id: "biryani",
      service_date: date.toISOString().slice(0, 10),
      quantity_sold: weekend ? 60 : 40,
      quantity_prepared: weekend ? 65 : 45,
    });
  }
  return rows;
}

describe("Built-in ML engines (used when the Python service is not deployed)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("forecasts demand per menu item with a weekend pattern and honest metrics", () => {
    const res = forecastDemandBuiltin({
      horizon_days: 7,
      meal_records: mealHistory(42),
      menu_items: [{ id: "biryani", name: "Chicken Biryani" }],
    });
    expect(res.model_name).toBe("seasonal_baseline_v1");
    expect(res.insufficient_data).toBe(false);
    expect(res.predictions).toHaveLength(7);
    const weekend = res.predictions.filter((p) => [0, 6].includes(new Date(`${p.forecast_date}T00:00:00Z`).getUTCDay()));
    const weekday = res.predictions.filter((p) => ![0, 6].includes(new Date(`${p.forecast_date}T00:00:00Z`).getUTCDay()));
    expect(Math.min(...weekend.map((p) => p.predicted_servings))).toBeGreaterThan(Math.max(...weekday.map((p) => p.predicted_servings)));
    for (const p of res.predictions) {
      expect(p.lower_bound_servings).toBeLessThanOrEqual(p.predicted_servings);
      expect(p.upper_bound_servings).toBeGreaterThanOrEqual(p.predicted_servings);
    }
    expect(res.model_metrics.mae).toBeTypeOf("number");
  });

  it("flags short history instead of pretending to be accurate", () => {
    const res = forecastDemandBuiltin({ horizon_days: 14, meal_records: mealHistory(5), menu_items: [{ id: "biryani", name: "B" }] });
    expect(res.insufficient_data).toBe(true);
    expect(res.predictions.every((p) => p.confidence_score === 0.45)).toBe(true);
    expect(forecastDemandBuiltin({ horizon_days: 7, meal_records: [], menu_items: [] }).predictions).toEqual([]);
  });

  it("detects a waste spike and a prepared-vs-served gap", () => {
    const waste = Array.from({ length: 10 }, (_, i) => ({
      recorded_at: `2026-11-${String(i + 1).padStart(2, "0")}T12:00:00Z`,
      quantity_wasted_kg: i === 8 ? 20 : 5 + (i % 2) * 0.2,
    }));
    const res = detectAnomaliesBuiltin({
      waste_records: waste,
      meal_records: [{ menu_item_name: "Veg Biryani", service_date: "2026-11-09", quantity_prepared: 50, quantity_sold: 20 }],
      stock_adjustments: [],
    });
    expect(res.anomalies.some((a) => a.anomaly_category === "waste_spike" && a.detected_at.startsWith("2026-11-09"))).toBe(true);
    expect(res.anomalies.some((a) => a.anomaly_category === "prep_vs_served_gap" && a.severity === "high")).toBe(true);
    expect(res.count).toBe(res.anomalies.length);
  });

  it("treats a localhost AI_SERVICE_URL on Vercel as not connected", async () => {
    const { mlServiceConfigured } = await import("@/lib/ml/client");
    vi.stubEnv("AI_SERVICE_URL", "http://localhost:8000");
    vi.stubEnv("VERCEL", "1");
    expect(mlServiceConfigured()).toBe(false);
    vi.stubEnv("AI_SERVICE_URL", "https://traytrack-ml.vercel.app");
    expect(mlServiceConfigured()).toBe(true);
    vi.stubEnv("AI_SERVICE_URL", "");
    expect(mlServiceConfigured()).toBe(false);
  });

  it("never plans more prep than the ingredients in stock allow", () => {
    const res = optimizePrepBuiltin({
      forecast_items: [
        { menu_item_id: "a", menu_item_name: "A", predicted_servings: 100 },
        { menu_item_id: "b", menu_item_name: "B", predicted_servings: 50 },
      ],
      recipes: [
        { menu_item_id: "a", ingredient_id: "rice", quantity_per_serving: 0.2 },
        { menu_item_id: "b", ingredient_id: "rice", quantity_per_serving: 0.2 },
      ],
      inventory: [{ ingredient_id: "rice", ingredient_name: "Rice", unit: "kg", quantity_on_hand: 15 }],
      waste_rates_by_item: { a: 0.02, b: 0.2 },
    });
    const rice = res.ingredient_requirements.find((r) => r.ingredient_id === "rice")!;
    expect(rice.required_quantity).toBeLessThanOrEqual(15);
    expect(rice.shortfall).toBe(0);
    expect(res.items.find((i) => i.menu_item_id === "b")!.expected_leftover_risk).toBe("high");
  });
});
