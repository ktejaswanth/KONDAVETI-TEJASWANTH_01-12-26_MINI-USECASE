import { z } from "zod";
import { generateStructuredGeminiResponse } from "@/lib/gemini/client";
import {
  STRUCTURED_RECOMMENDATION_INSTRUCTIONS,
  TRAYTRACK_SYSTEM_PROMPT,
} from "@/lib/gemini/prompts";
import {
  structuredRecommendationArraySchema,
  type StructuredRecommendation,
} from "@/lib/security/validation";

const explanationSchema = z.object({
  summary: z.string().min(10).max(2000),
});

export async function explainForecastWithGemini(params: {
  restaurantId: string;
  userId: string;
  horizonDays: number;
  insufficientData: boolean;
  metrics: Record<string, unknown>;
  predictionsSample: unknown[];
}): Promise<string> {
  const prompt = `Summarize this ML demand forecast (${params.horizonDays} days) for a restaurant manager.
Insufficient data flag: ${params.insufficientData}.
Model metrics: ${JSON.stringify(params.metrics)}
Sample predictions: ${JSON.stringify(params.predictionsSample.slice(0, 20))}

Distinguish model predictions from historical measurements, note confidence/error metrics, and highlight top expected high-demand items.`;

  const { data } = await generateStructuredGeminiResponse({
    restaurantId: params.restaurantId,
    userId: params.userId,
    systemInstruction: `${TRAYTRACK_SYSTEM_PROMPT}\nReturn JSON: { "summary": "string" }`,
    prompt,
    schema: explanationSchema,
  });

  return data.summary;
}

export async function generateInventoryAndCostRecommendations(params: {
  restaurantId: string;
  userId: string;
  replenishmentData: unknown[];
  costData: Record<string, unknown>;
  anomaliesData: unknown[];
}): Promise<StructuredRecommendation[]> {
  const prompt = `Generate structured manager recommendations grounded strictly in these calculated datasets:

INVENTORY REPLENISHMENT & RISK:
${JSON.stringify(params.replenishmentData, null, 2)}

COST & WASTE LOSS BREAKDOWN:
${JSON.stringify(params.costData, null, 2)}

DETECTED ANOMALIES (never assign personal blame):
${JSON.stringify(params.anomaliesData, null, 2)}`;

  const { data } = await generateStructuredGeminiResponse({
    restaurantId: params.restaurantId,
    userId: params.userId,
    systemInstruction: STRUCTURED_RECOMMENDATION_INSTRUCTIONS,
    prompt,
    schema: structuredRecommendationArraySchema,
    useReasoningModel: true,
  });

  return data.recommendations;
}
