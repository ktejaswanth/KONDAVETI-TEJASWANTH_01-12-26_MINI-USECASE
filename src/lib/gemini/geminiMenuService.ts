import type { SupabaseClient } from "@supabase/supabase-js";
import { generateStructuredGeminiResponse } from "@/lib/gemini/client";
import { STRUCTURED_RECOMMENDATION_INSTRUCTIONS } from "@/lib/gemini/prompts";
import { executeApprovedAnalyticsTool } from "@/lib/gemini/tools";
import {
  structuredRecommendationArraySchema,
  type StructuredRecommendation,
} from "@/lib/security/validation";

export async function generateMenuOptimizationRecommendations(params: {
  supabase: SupabaseClient;
  restaurantId: string;
  userId: string;
}): Promise<{
  recommendations: StructuredRecommendation[];
  menuPerformance: Record<string, unknown>;
  usage: { modelId: string; totalTokens?: number; latencyMs: number };
}> {
  const menuPerformance = await executeApprovedAnalyticsTool(
    "get_menu_performance",
    { days: 30 },
    params
  );

  const prompt = `Analyze this menu item performance, selling price, recipe cost per serving, unsold prep gaps, and recorded waste.
Identify excessive portions, high-waste dishes, low-performing items, expensive ingredient combinations, and preparation quantity adjustments.
Set category to "menu" and source_module to "ai_menu_optimization". Never suggest automatic price or recipe edits without manager approval.

MENU PERFORMANCE DATA (30 DAYS):
${JSON.stringify(menuPerformance, null, 2)}`;

  const { data, usage } = await generateStructuredGeminiResponse({
    restaurantId: params.restaurantId,
    userId: params.userId,
    systemInstruction: STRUCTURED_RECOMMENDATION_INSTRUCTIONS,
    prompt,
    schema: structuredRecommendationArraySchema,
    useReasoningModel: false,
  });

  return { recommendations: data.recommendations, menuPerformance, usage };
}
