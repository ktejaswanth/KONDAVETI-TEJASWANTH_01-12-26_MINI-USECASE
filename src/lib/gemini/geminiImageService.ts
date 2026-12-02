import { z } from "zod";
import {
  enforceGeminiRateLimit,
  getGeminiClient,
  parseAndValidateGeminiJson,
  withGeminiTimeout,
} from "@/lib/gemini/client";
import { TRAYTRACK_SYSTEM_PROMPT } from "@/lib/gemini/prompts";

const geminiVisionAnalysisSchema = z.object({
  detected_food_items: z.array(
    z.object({
      name: z.string(),
      confidence: z.number().min(0).max(1),
    })
  ),
  food_category: z.string(),
  estimated_leftover_percentage: z.number().min(0).max(100),
  uncertainty_notes: z.string(),
});

export type GeminiVisionSummary = z.infer<typeof geminiVisionAnalysisSchema>;

/**
 * Complementary visual understanding via Gemini multimodal API.
 * Does NOT fabricate physical weight measurements (returns null weight unless calibrated scale exists).
 */
export async function analyzeFoodWasteImageWithGemini(params: {
  restaurantId: string;
  userId: string;
  imageBase64: string;
  mimeType: string;
}): Promise<GeminiVisionSummary> {
  await enforceGeminiRateLimit(params.restaurantId, params.userId);
  const { client, defaultModel, timeoutMs, maxOutputTokens } = getGeminiClient();

  const systemInstruction = `${TRAYTRACK_SYSTEM_PROMPT}

You are assisting kitchen staff with visual inspection of a leftover plate or tray photo.
Return strictly valid JSON:
{
  "detected_food_items": [{ "name": "string", "confidence": 0.0_to_1.0 }],
  "food_category": "string",
  "estimated_leftover_percentage": 0_to_100,
  "uncertainty_notes": "Explain visual occlusions, lighting, and explicitly note that physical weight cannot be accurately measured from a 2D image without a calibrated scale."
}`;

  const response = await withGeminiTimeout(
    client.models.generateContent({
      model: defaultModel,
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                mimeType: params.mimeType,
                data: params.imageBase64,
              },
            },
            {
              text: "Identify the visible leftover food categories and estimate the visible leftover proportion on the plate/tray.",
            },
          ],
        },
      ],
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        temperature: 0.1,
        maxOutputTokens,
      },
    }),
    timeoutMs
  );

  return parseAndValidateGeminiJson(
    response.text || "",
    geminiVisionAnalysisSchema
  );
}
