import { getServerEnv } from "@/lib/env";
import { detectAnomaliesBuiltin, forecastDemandBuiltin, optimizePrepBuiltin } from "./fallback";

export class MLServiceError extends Error {
  status: number;
  constructor(message: string, status = 503) {
    super(message);
    this.status = status;
  }
}

/**
 * Whether the Python AI/ML service can be called at all. A localhost URL in a deployed
 * build (e.g. AI_SERVICE_URL copied from .env.example to Vercel) can never be reached.
 */
export function mlServiceConfigured(): boolean {
  const url = getServerEnv().aiServiceUrl.trim();
  if (!url) return false;
  const deployed = Boolean(process.env.VERCEL) || process.env.NODE_ENV === "production";
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:|\/|$)/i.test(url);
  return !(deployed && isLocal);
}

/**
 * Runs the Python service when it is available; otherwise (not configured, unreachable,
 * or a 5xx) uses the built-in TypeScript engine so the feature still works.
 */
async function withBuiltinFallback<T>(label: string, remote: () => Promise<T>, builtin: () => T): Promise<T> {
  if (!mlServiceConfigured()) return builtin();
  try {
    return await remote();
  } catch (err) {
    if (err instanceof MLServiceError && err.status >= 500) {
      console.warn(`[ml] ${label}: Python service unavailable, using built-in engine. ${err.message}`);
      return builtin();
    }
    throw err;
  }
}

async function callMlService<T>(
  path: string,
  init: RequestInit,
  timeoutMs = 25_000
): Promise<T> {
  const env = getServerEnv();
  if (!mlServiceConfigured()) {
    throw new MLServiceError(
      "Python AI/ML service is not connected (set AI_SERVICE_URL to the deployed services/ai-ml URL).",
      503
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers = new Headers(init.headers);
    if (env.aiServiceSecret) {
      headers.set("X-AI-Service-Secret", env.aiServiceSecret);
    }

    const targetUrl = `${env.aiServiceUrl.replace(/\/$/, "")}${path}`;
    const reqInit: RequestInit = {
      ...init,
      headers,
      signal: controller.signal,
    };

    let res: Response;
    try {
      res = await fetch(targetUrl, reqInit);
    } catch (fetchErr) {
      if (targetUrl.startsWith("http://localhost:") || targetUrl.startsWith("http://localhost/")) {
        res = await fetch(
          targetUrl.replace("http://localhost", "http://127.0.0.1"),
          reqInit
        );
      } else {
        throw fetchErr;
      }
    }

    if (!res.ok) {
      const body = await res.text();
      throw new MLServiceError(
        `ML service returned ${res.status}: ${body || res.statusText}`,
        res.status >= 400 && res.status < 500 ? res.status : 502
      );
    }

    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof MLServiceError) throw err;
    throw new MLServiceError(
      `Unable to reach Python AI/ML service at ${env.aiServiceUrl}. Ensure FastAPI is running. (${
        err instanceof Error ? err.message : "network error"
      })`,
      503
    );
  } finally {
    clearTimeout(timer);
  }
}

export interface VisionMlResult {
  image_id: string;
  detected_food_items: Array<{
    label: string;
    confidence: number;
    bbox?: number[];
    area_pct?: number;
  }>;
  food_category: string;
  estimated_leftover_percentage: number;
  estimated_weight_grams: number | null;
  confidence_score: number;
  detection_method: string;
  uncertainty_notes: string;
  requires_human_verification: boolean;
  annotated_image_base64?: string;
}

export async function analyzeImageWithMlService(params: {
  imageId: string;
  fileBuffer: Buffer;
  filename: string;
  mimeType: string;
  calibratedPlateAreaGrams?: number | null;
}): Promise<VisionMlResult> {
  const form = new FormData();
  form.append("image_id", params.imageId);
  form.append(
    "file",
    new Blob([new Uint8Array(params.fileBuffer)], { type: params.mimeType }),
    params.filename
  );
  if (params.calibratedPlateAreaGrams && params.calibratedPlateAreaGrams > 0) {
    form.append("calibrated_plate_area_grams", String(params.calibratedPlateAreaGrams));
  }

  return callMlService<VisionMlResult>("/api/v1/vision/analyze", {
    method: "POST",
    body: form,
  });
}

export interface ForecastMlResponse {
  model_name: string;
  insufficient_data: boolean;
  data_points_used: number;
  model_metrics: Record<string, unknown>;
  predictions: Array<{
    menu_item_id: string;
    menu_item_name: string;
    forecast_date: string;
    predicted_servings: number;
    lower_bound_servings: number;
    upper_bound_servings: number;
    confidence_score: number;
  }>;
}

export async function runDemandForecastMl(payload: {
  horizon_days: number;
  meal_records: Array<Record<string, unknown>>;
  menu_items: Array<Record<string, unknown>>;
}): Promise<ForecastMlResponse> {
  return withBuiltinFallback(
    "forecast",
    () =>
      callMlService<ForecastMlResponse>(
        "/api/v1/forecasting/train-predict",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
        35_000
      ),
    () => forecastDemandBuiltin(payload)
  );
}

export interface AnomalyMlEvent {
  anomaly_category:
    | "waste_spike"
    | "ingredient_usage_spike"
    | "menu_performance_shift"
    | "abnormal_stock_adjustment"
    | "prep_vs_served_gap";
  detected_at: string;
  menu_item_id?: string | null;
  ingredient_id?: string | null;
  affected_entity_name: string;
  actual_measurement: number;
  expected_baseline: number;
  deviation_pct: number;
  unit: string;
  severity: "low" | "medium" | "high" | "critical";
  explanation: string;
  suggested_investigation: string;
}

export async function runAnomalyDetectionMl(payload: {
  waste_records: Array<Record<string, unknown>>;
  meal_records: Array<Record<string, unknown>>;
  stock_adjustments: Array<Record<string, unknown>>;
}): Promise<{ count: number; anomalies: AnomalyMlEvent[] }> {
  return withBuiltinFallback(
    "anomalies",
    () =>
      callMlService<{ count: number; anomalies: AnomalyMlEvent[] }>("/api/v1/anomalies/detect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    () => detectAnomaliesBuiltin(payload)
  );
}

export interface PrepOptimizationMlResponse {
  items: Array<{
    menu_item_id: string;
    menu_item_name: string;
    predicted_demand_servings: number;
    recommended_prep_servings: number;
    expected_leftover_risk: "low" | "medium" | "high";
  }>;
  ingredient_requirements: Array<{
    ingredient_id: string;
    ingredient_name: string;
    unit: string;
    required_quantity: number;
    available_quantity: number;
    shortfall: number;
  }>;
  optimization_notes: string;
}

export async function runPrepOptimizationMl(payload: {
  forecast_items: Array<Record<string, unknown>>;
  recipes: Array<Record<string, unknown>>;
  inventory: Array<Record<string, unknown>>;
  waste_rates_by_item: Record<string, number>;
}): Promise<PrepOptimizationMlResponse> {
  return withBuiltinFallback(
    "preparation",
    () =>
      callMlService<PrepOptimizationMlResponse>("/api/v1/preparation/optimize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    () => optimizePrepBuiltin(payload)
  );
}
