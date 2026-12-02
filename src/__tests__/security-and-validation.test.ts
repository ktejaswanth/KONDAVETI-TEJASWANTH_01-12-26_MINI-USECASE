import { describe, expect, it, beforeEach } from "vitest";
import { parseAndValidateGeminiJson, GeminiServiceError } from "@/lib/gemini/client";
import {
  buildUserRestaurantRateKey,
  checkRateLimit,
  checkRateLimitDistributed,
  clearRateLimitStore,
} from "@/lib/security/rate-limit";
import {
  structuredRecommendationArraySchema,
  validateImageBufferSignature,
  validateUploadedImageFile,
} from "@/lib/security/validation";

describe("Security, Rate Limiting & AI Response Validation", () => {
  beforeEach(() => {
    clearRateLimitStore();
  });

  it("enforces sliding-window rate limiting per user/restaurant", async () => {
    const key = buildUserRestaurantRateKey("gemini", "rest-1", "user-1");
    expect(key).toBe("gemini:rest:rest-1:user:user-1");
    expect(checkRateLimit(key, 2).allowed).toBe(true);
    expect(checkRateLimit(key, 2).allowed).toBe(true);
    const third = checkRateLimit(key, 2);
    expect(third.allowed).toBe(false);
    expect(third.remaining).toBe(0);

    // Different user/restaurant stays isolated
    const other = await checkRateLimitDistributed({
      scope: "gemini",
      restaurantId: "rest-2",
      userId: "user-2",
      limitPerMinute: 2,
    });
    expect(other.allowed).toBe(true);
  });

  it("validates uploaded image MIME type, size, and magic-byte header", () => {
    const badFile = new File(["hello"], "evil.exe", { type: "application/x-msdownload" });
    expect(validateUploadedImageFile(badFile).valid).toBe(false);

    const goodFile = new File([new Uint8Array(1024)], "plate.jpg", {
      type: "image/jpeg",
    });
    expect(validateUploadedImageFile(goodFile).valid).toBe(true);

    // Spoofed executable pretending to be JPEG must fail magic-byte validation
    const spoofedBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(validateImageBufferSignature(spoofedBytes, "image/jpeg").valid).toBe(false);

    const validJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(validateImageBufferSignature(validJpeg, "image/jpeg").valid).toBe(true);

    const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    expect(validateImageBufferSignature(validPng, "image/png").valid).toBe(true);

    const validWebp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
    expect(validateImageBufferSignature(validWebp, "image/webp").valid).toBe(true);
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
