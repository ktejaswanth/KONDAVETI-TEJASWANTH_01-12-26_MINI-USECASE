import { z } from "zod";
import { generateStructuredGeminiResponse } from "@/lib/gemini/client";
import { TRAYTRACK_SYSTEM_PROMPT } from "@/lib/gemini/prompts";

const reportSummarySchema = z.object({
  executiveSummary: z.string().min(10).max(2500),
  keyFindings: z.array(z.string().min(3).max(400)).max(8),
  recommendations: z.array(
    z.object({
      title: z.string().min(3).max(150),
      action: z.string().min(5).max(500),
      priority: z.enum(["critical", "high", "medium", "low"]),
    })
  ).max(6),
});

export type GeminiReportNarrative = z.infer<typeof reportSummarySchema>;

export async function generateReportSummary(params: {
  restaurantId: string;
  userId: string;
  reportType: string;
  periodStart: string;
  periodEnd: string;
  computedMetrics: Record<string, unknown>;
}): Promise<{
  narrative: GeminiReportNarrative;
  usage: { modelId: string; totalTokens?: number; latencyMs: number };
}> {
  const systemInstruction = `${TRAYTRACK_SYSTEM_PROMPT}

Return strictly valid JSON:
{
  "executiveSummary": "concise management summary referencing ONLY the supplied metrics",
  "keyFindings": ["bullet findings grounded in numbers"],
  "recommendations": [{ "title": "...", "action": "...", "priority": "critical|high|medium|low" }]
}`;

  const prompt = `Generate a management summary for a "${params.reportType}" report covering ${params.periodStart} to ${params.periodEnd}.

VERIFIED DATABASE METRICS:
${JSON.stringify(params.computedMetrics, null, 2)}

Remember: Do not invent numbers that do not appear in VERIFIED DATABASE METRICS. Distinguish estimates from measured figures.`;

  const { data, usage } = await generateStructuredGeminiResponse({
    restaurantId: params.restaurantId,
    userId: params.userId,
    systemInstruction,
    prompt,
    schema: reportSummarySchema,
    useReasoningModel: true,
  });

  return { narrative: data, usage };
}
