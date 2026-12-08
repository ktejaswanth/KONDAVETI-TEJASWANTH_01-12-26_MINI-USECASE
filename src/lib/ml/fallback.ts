// Built-in TypeScript versions of the Python AI/ML engines (services/ai-ml).
// Used automatically when the Python FastAPI service is not deployed or unreachable
// (e.g. on Vercel without AI_SERVICE_URL), so forecasting, anomaly detection and the
// preparation planner keep working. Same inputs and output shapes as the Python service.

import type { AnomalyMlEvent, ForecastMlResponse, PrepOptimizationMlResponse } from "./client";

const MIN_HISTORY_DAYS = 14;
const DAY_MS = 86_400_000;

const num = (v: unknown) => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
};
const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const std = (xs: number[]) => {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
};
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const toDate = (s: unknown) => new Date(`${String(s).slice(0, 10)}T00:00:00Z`);

// ---------------------------------------------------------------------------
// Demand forecasting: day-of-week seasonal profile x recent trend (per menu item)
// ---------------------------------------------------------------------------

/** Predicts one day from a history (oldest -> newest) of [dayOfWeek, servings]. */
function seasonalPredict(history: Array<{ dow: number; qty: number }>, dow: number) {
  const overall = mean(history.map((h) => h.qty));
  if (overall <= 0) return 0;
  const sameDay = history.filter((h) => h.dow === dow).map((h) => h.qty);
  const dowFactor = sameDay.length ? mean(sameDay.slice(-4)) / overall : 1;
  const recent = mean(history.slice(-7).map((h) => h.qty));
  const level = history.length >= 7 ? 0.6 * recent + 0.4 * overall : overall;
  return Math.max(0, level * (Number.isFinite(dowFactor) ? dowFactor : 1));
}

export function forecastDemandBuiltin(payload: {
  horizon_days: number;
  meal_records: Array<Record<string, unknown>>;
  menu_items: Array<Record<string, unknown>>;
}): ForecastMlResponse {
  const model_name = "seasonal_baseline_v1";
  const horizon = [7, 14, 30].includes(payload.horizon_days) ? payload.horizon_days : 7;
  const items = payload.menu_items.filter((m) => m.id);
  if (!items.length) {
    return { model_name, insufficient_data: true, data_points_used: 0, model_metrics: { reason: "No active menu items found." }, predictions: [] };
  }

  // daily totals per item
  const byItem = new Map<string, Map<string, number>>();
  const allDays = new Set<string>();
  for (const r of payload.meal_records) {
    const id = String(r.menu_item_id ?? "");
    if (!id || !r.service_date) continue;
    const day = String(r.service_date).slice(0, 10);
    allDays.add(day);
    const m = byItem.get(id) ?? new Map<string, number>();
    m.set(day, (m.get(day) ?? 0) + num(r.quantity_sold));
    byItem.set(id, m);
  }
  const knownItems = items.filter((i) => byItem.has(String(i.id)));
  if (!knownItems.length) {
    return {
      model_name,
      insufficient_data: true,
      data_points_used: 0,
      model_metrics: { reason: `At least ${MIN_HISTORY_DAYS} days of meal sales records are needed to forecast.` },
      predictions: [],
    };
  }

  const uniqueDays = allDays.size;
  const insufficient = uniqueDays < MIN_HISTORY_DAYS;
  const lastDay = [...allDays].sort().at(-1)!;
  const tomorrow = new Date(Date.now() + DAY_MS);
  const start = new Date(Math.max(toDate(isoDay(tomorrow)).getTime(), toDate(lastDay).getTime() + DAY_MS));

  // Backtest on the latest 20% of each item's history to report honest error metrics
  const absErrors: number[] = [];
  const residuals: number[] = [];
  let rows = 0;
  const histories = new Map<string, Array<{ dow: number; qty: number }>>();
  for (const item of items) {
    const series = [...(byItem.get(String(item.id)) ?? new Map()).entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, qty]) => ({ dow: toDate(day).getUTCDay(), qty }));
    rows += series.length;
    histories.set(String(item.id), series);
    const split = Math.floor(series.length * 0.8);
    if (series.length >= 10) {
      for (let i = split; i < series.length; i++) {
        const pred = seasonalPredict(series.slice(0, i), series[i].dow);
        absErrors.push(Math.abs(series[i].qty - pred));
        residuals.push(series[i].qty - pred);
      }
    }
  }
  const metrics: Record<string, unknown> = {
    engine: "built-in (Python ML service not connected)",
    unique_history_days: uniqueDays,
    training_rows: rows,
  };
  if (absErrors.length) {
    metrics.mae = round(mean(absErrors));
    metrics.rmse = round(Math.sqrt(mean(residuals.map((r) => r * r))));
  } else {
    metrics.note = "Validation metrics unavailable due to small historical sample size.";
  }
  const residualStd = Math.max(1, residuals.length ? std(residuals) : 2);

  const predictions: ForecastMlResponse["predictions"] = [];
  for (let d = 0; d < horizon; d++) {
    const date = new Date(start.getTime() + d * DAY_MS);
    for (const item of items) {
      const history = histories.get(String(item.id)) ?? [];
      const pred = history.length ? seasonalPredict(history, date.getUTCDay()) : 0;
      const margin = 1.28 * residualStd; // ~80% interval
      const conf = insufficient ? 0.45 : round(Math.max(0.5, Math.min(0.95, 1 - residualStd / Math.max(1, pred + 5))), 4);
      predictions.push({
        menu_item_id: String(item.id),
        menu_item_name: String(item.name ?? ""),
        forecast_date: isoDay(date),
        predicted_servings: round(pred),
        lower_bound_servings: round(Math.max(0, pred - margin)),
        upper_bound_servings: round(pred + margin),
        confidence_score: conf,
      });
    }
  }

  return { model_name, insufficient_data: insufficient, data_points_used: rows, model_metrics: metrics, predictions };
}

// ---------------------------------------------------------------------------
// Anomaly detection: robust (median / MAD) baselines instead of Isolation Forest
// ---------------------------------------------------------------------------

export function detectAnomaliesBuiltin(payload: {
  waste_records: Array<Record<string, unknown>>;
  meal_records: Array<Record<string, unknown>>;
  stock_adjustments: Array<Record<string, unknown>>;
}): { count: number; anomalies: AnomalyMlEvent[] } {
  const anomalies: AnomalyMlEvent[] = [];

  // 1. Daily waste spikes
  const daily = new Map<string, number>();
  for (const w of payload.waste_records) {
    if (!w.recorded_at) continue;
    const day = String(w.recorded_at).slice(0, 10);
    daily.set(day, (daily.get(day) ?? 0) + num(w.quantity_wasted_kg));
  }
  if (daily.size >= 7) {
    const values = [...daily.values()];
    const base = median(values);
    const mad = median(values.map((v) => Math.abs(v - base))) || 0.01;
    for (const [day, kg] of [...daily.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const robustZ = (0.6745 * (kg - base)) / mad;
      if (robustZ > 3.5 && kg > base * 1.35) {
        const dev = ((kg - base) / Math.max(0.01, base)) * 100;
        anomalies.push({
          anomaly_category: "waste_spike",
          detected_at: `${day}T18:00:00Z`,
          affected_entity_name: "Daily Total Kitchen Waste",
          actual_measurement: round(kg),
          expected_baseline: round(base),
          deviation_pct: round(dev, 1),
          unit: "kg",
          severity: dev >= 100 ? "critical" : dev >= 60 ? "high" : "medium",
          explanation: `Recorded waste of ${kg.toFixed(2)} kg on ${day} exceeded the historical median baseline of ${base.toFixed(2)} kg by ${dev.toFixed(1)}%.`,
          suggested_investigation: "Review batch sizes, meal-period demand alignment, and storage logs for that service date.",
        });
      }
    }
  }

  // 2. Prepared vs served gaps
  let gaps = 0;
  for (const m of payload.meal_records) {
    if (gaps >= 10) break;
    const prepared = num(m.quantity_prepared);
    const sold = num(m.quantity_sold);
    if (prepared < 5) continue;
    const gap = Math.max(0, prepared - sold);
    const gapPct = (gap / prepared) * 100;
    if (gapPct < 35) continue;
    gaps++;
    const name = String(m.menu_item_name || "Menu Item");
    anomalies.push({
      anomaly_category: "prep_vs_served_gap",
      detected_at: `${m.service_date}T22:00:00Z`,
      menu_item_id: (m.menu_item_id as string) ?? null,
      affected_entity_name: name,
      actual_measurement: round(gap, 1),
      expected_baseline: round(prepared * 0.1, 1),
      deviation_pct: round(gapPct, 1),
      unit: "servings",
      severity: gapPct >= 50 ? "high" : "medium",
      explanation: `${name} had ${Math.round(prepared)} servings prepared vs ${Math.round(sold)} served (${gapPct.toFixed(1)}% unserved gap) on ${m.service_date}.`,
      suggested_investigation: "Compare prep plan target with actual footfall and adjust batch staging for this day of week.",
    });
  }

  // 3. Abnormal stock adjustments
  if (payload.stock_adjustments.length >= 5) {
    const withDelta = payload.stock_adjustments.map((s) => ({
      s,
      delta: num(s.new_quantity) - num(s.previous_quantity),
    }));
    const medDelta = median(withDelta.map((x) => Math.abs(x.delta)));
    withDelta
      .filter((x) => Math.abs(x.delta) > Math.max(5, medDelta * 2.5))
      .slice(0, 8)
      .forEach(({ s, delta }) => {
        const name = String(s.ingredient_name || "Ingredient");
        const actual = round(Math.abs(delta));
        anomalies.push({
          anomaly_category: "abnormal_stock_adjustment",
          detected_at: String(s.created_at ?? ""),
          ingredient_id: (s.ingredient_id as string) ?? null,
          affected_entity_name: name,
          actual_measurement: actual,
          expected_baseline: round(medDelta),
          deviation_pct: round(((actual - medDelta) / Math.max(0.1, medDelta)) * 100, 1),
          unit: String(s.unit || "units"),
          severity: "medium",
          explanation: `Stock adjustment of ${delta >= 0 ? "+" : ""}${delta.toFixed(2)} on ${name} (reason: ${s.reason}) is significantly larger than the typical adjustment magnitude (${medDelta.toFixed(2)}).`,
          suggested_investigation: "Verify unit conversion consistency, delivery invoices, and storage temperature logs.",
        });
      });
  }

  return { count: anomalies.length, anomalies };
}

// ---------------------------------------------------------------------------
// Preparation optimisation: demand caps + proportional scaling to fit stock
// ---------------------------------------------------------------------------

export function optimizePrepBuiltin(payload: {
  forecast_items: Array<Record<string, unknown>>;
  recipes: Array<Record<string, unknown>>;
  inventory: Array<Record<string, unknown>>;
  waste_rates_by_item: Record<string, number>;
}): PrepOptimizationMlResponse {
  const { forecast_items, recipes, inventory, waste_rates_by_item } = payload;
  if (!forecast_items.length) {
    return { items: [], ingredient_requirements: [], optimization_notes: "No forecast items supplied." };
  }

  const stock = new Map<string, { available: number; name: string; unit: string }>();
  for (const inv of inventory) {
    stock.set(String(inv.ingredient_id), {
      available: num(inv.quantity_on_hand),
      name: String(inv.ingredient_name ?? "Unknown"),
      unit: String(inv.unit ?? "kg"),
    });
  }
  const recipeByItem = new Map<string, Array<Record<string, unknown>>>();
  for (const r of recipes) {
    const id = String(r.menu_item_id);
    recipeByItem.set(id, [...(recipeByItem.get(id) ?? []), r]);
  }
  const perServing = (r: Record<string, unknown>) => num(r.quantity_per_serving) * (1 + num(r.prep_loss_factor));

  // Upper target per item (same safety rule as the Python solver)
  const plan = forecast_items.map((item) => {
    const id = String(item.menu_item_id);
    const demand = num(item.predicted_servings);
    const wasteRate = num(waste_rates_by_item[id]);
    const upper = Math.max(0, Math.round(demand * (wasteRate < 0.08 ? 1.05 : 0.95)));
    return { item, id, demand, wasteRate, qty: upper };
  });

  // Scale down items that use an over-subscribed ingredient until every stock cap is respected
  let constrained = false;
  for (let pass = 0; pass < 8; pass++) {
    let changed = false;
    for (const [ingId, info] of stock) {
      const users = plan.filter((p) => (recipeByItem.get(p.id) ?? []).some((r) => String(r.ingredient_id) === ingId));
      if (!users.length) continue;
      const need = users.reduce(
        (sum, p) =>
          sum +
          p.qty *
            (recipeByItem.get(p.id) ?? [])
              .filter((r) => String(r.ingredient_id) === ingId)
              .reduce((a, r) => a + perServing(r), 0),
        0
      );
      if (need > info.available + 1e-9 && need > 0) {
        const ratio = Math.max(0, info.available) / need;
        users.forEach((p) => (p.qty = Math.floor(p.qty * ratio)));
        changed = constrained = true;
      }
    }
    if (!changed) break;
  }

  const totals = new Map<string, PrepOptimizationMlResponse["ingredient_requirements"][number]>();
  const items = plan.map((p) => {
    for (const r of recipeByItem.get(p.id) ?? []) {
      const ingId = String(r.ingredient_id);
      const inv = stock.get(ingId) ?? { available: 0, name: String(r.ingredient_name ?? "Unknown"), unit: String(r.unit ?? "kg") };
      const t = totals.get(ingId) ?? {
        ingredient_id: ingId,
        ingredient_name: inv.name,
        unit: inv.unit,
        required_quantity: 0,
        available_quantity: inv.available,
        shortfall: 0,
      };
      t.required_quantity += p.qty * perServing(r);
      totals.set(ingId, t);
    }
    return {
      menu_item_id: p.id,
      menu_item_name: String(p.item.menu_item_name ?? ""),
      predicted_demand_servings: round(p.demand),
      recommended_prep_servings: p.qty,
      expected_leftover_risk: (p.wasteRate >= 0.15 ? "high" : p.wasteRate >= 0.08 ? "medium" : "low") as "low" | "medium" | "high",
    };
  });
  for (const t of totals.values()) {
    t.required_quantity = round(t.required_quantity, 3);
    t.shortfall = round(Math.max(0, t.required_quantity - t.available_quantity), 3);
  }

  return {
    items,
    ingredient_requirements: [...totals.values()],
    optimization_notes: constrained
      ? "Built-in planner: demand-capped targets scaled down to fit current ingredient stock (Python optimizer not connected)."
      : "Built-in planner: waste-adjusted demand targets; all ingredients are in stock (Python optimizer not connected).",
  };
}
