import type { SupabaseClient } from "@supabase/supabase-js";
import { generateStructuredGeminiResponse } from "@/lib/gemini/client";
import { STRUCTURED_RECOMMENDATION_INSTRUCTIONS } from "@/lib/gemini/prompts";
import { executeApprovedAnalyticsTool } from "@/lib/gemini/tools";
import {
  structuredRecommendationArraySchema,
  type StructuredRecommendation,
} from "@/lib/security/validation";

export async function generateOperationalInsights(params: {
  supabase: SupabaseClient;
  restaurantId: string;
  userId: string;
}): Promise<{
  recommendations: StructuredRecommendation[];
  usage: { modelId: string; totalTokens?: number; latencyMs: number };
}> {
  const [wasteSummary, inventoryStatus, financialSummary, sustainabilitySummary] =
    await Promise.all([
      executeApprovedAnalyticsTool("get_waste_summary", { days: 30 }, params),
      executeApprovedAnalyticsTool("get_inventory_status", {}, params),
      executeApprovedAnalyticsTool("get_financial_summary", { days: 30 }, params),
      executeApprovedAnalyticsTool("get_sustainability_summary", {}, params),
    ]);

  const prompt = `Analyze these real authorized restaurant datasets and generate up to 6 prioritized, actionable recommendations for manager review (covering waste reduction, inventory risk, cost optimization, and sustainability where supported by data):

WASTE SUMMARY (30 DAYS):
${JSON.stringify(wasteSummary, null, 2)}

INVENTORY STATUS:
${JSON.stringify(inventoryStatus, null, 2)}

FINANCIAL SUMMARY (30 DAYS):
${JSON.stringify(financialSummary, null, 2)}

SUSTAINABILITY SUMMARY:
${JSON.stringify(sustainabilitySummary, null, 2)}`;

  const { data, usage } = await generateStructuredGeminiResponse({
    restaurantId: params.restaurantId,
    userId: params.userId,
    systemInstruction: STRUCTURED_RECOMMENDATION_INSTRUCTIONS,
    prompt,
    schema: structuredRecommendationArraySchema,
    useReasoningModel: true,
  });

  return { recommendations: data.recommendations, usage };
}
