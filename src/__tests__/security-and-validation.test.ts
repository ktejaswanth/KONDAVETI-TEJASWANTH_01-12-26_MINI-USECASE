import { describe, expect, it, beforeEach } from "vitest";
import { parseAndValidateGeminiJson, GeminiServiceError } from "@/lib/gemini/client";
import { checkRateLimit, clearRateLimitStore } from "@/lib/security/rate-limit";
import {
  structuredRecommendationArraySchema,
  validateUploadedImageFile,
} from "@/lib/security/validation";

describe("Security, Rate Limiting & AI Response Validation", () => {
  beforeEach(() => {
    clearRateLimitStore();
  });

  it("enforces sliding-window rate limiting per user/restaurant", () => {
    const key = "gemini:rest-1:user-1";
    expect(checkRateLimit(key, 2).allowed).toBe(true);
    expect(checkRateLimit(key, 2).allowed).toBe(true);
    const third = checkRateLimit(key, 2);
    expect(third.allowed).toBe(false);
    expect(third.remaining).toBe(0);
  });

  it("validates uploaded image MIME type and size", () => {
    const badFile = new File(["hello"], "evil.exe", { type: "application/x-msdownload" });
    expect(validateUploadedImageFile(badFile).valid).toBe(false);

    const goodFile = new File([new Uint8Array(1024)], "plate.jpg", {
      type: "image/jpeg",
    });
    expect(validateUploadedImageFile(goodFile).valid).toBe(true);
  });

  it("validates structured Gemini recommendations and rejects malformed output", () => {
    const validRaw = `\`\`\`json
    {
      "recommendations": [
        {
          "title": "Reduce Paneer Fried Rice batch size",
          "category": "menu",
          "description": "Recorded leftover weight averaged 2.1 kg/day.",
          "evidence": { "avgDailyWasteKg": 2.1 },
          "recommendation": "Reduce dinner prep batch by 15% and review portion scoop size.",
          "priority": "high",
          "confidence": 0.82,
          "estimated_impact": "Estimated 12 kg/month waste reduction",
          "estimated_financial_impact": 85.5,
          "required_approval": true,
          "source_module": "ai_menu_optimization"
        }
      ]
    }
    \`\`\``;

    const parsed = parseAndValidateGeminiJson(
      validRaw,
      structuredRecommendationArraySchema
    );
    expect(parsed.recommendations).toHaveLength(1);
    expect(parsed.recommendations[0].required_approval).toBe(true);

    expect(() =>
      parseAndValidateGeminiJson('{"recommendations":[{"title":"x"}]}', structuredRecommendationArraySchema)
    ).toThrow(GeminiServiceError);
  });
});
