import { z } from "zod";

export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const MAX_IMAGE_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const createWasteRecordSchema = z.object({
  restaurantId: z.string().uuid().optional(),
  menuItemId: z.string().uuid().nullable().optional(),
  ingredientId: z.string().uuid().nullable().optional(),
  wasteImageId: z.string().uuid().nullable().optional(),
  wasteCategory: z.enum([
    "plate_leftover",
    "prep_trim",
    "spoilage",
    "overproduction",
    "burnt_or_damaged",
    "expired",
  ]),
  quantityWastedKg: z.number().min(0).max(50000),
  estimatedCost: z.number().min(0).max(1000000).optional(),
  servingsWasted: z.number().min(0).max(10000).nullable().optional(),
  mealPeriod: z.enum(["breakfast", "lunch", "dinner", "all_day"]).default("all_day"),
  reasonNotes: z.string().max(1000).optional(),
  source: z
    .enum(["manual", "ai_vision_verified", "inventory_spoilage"])
    .default("manual"),
});

export const inventoryAdjustSchema = z.object({
  restaurantId: z.string().uuid().optional(),
  ingredientId: z.string().uuid(),
  newQuantity: z.number().min(0).max(1000000),
  reason: z.enum([
    "recount",
    "spoilage",
    "damage",
    "received_stock",
    "prep_correction",
    "other",
  ]),
  notes: z.string().max(500).optional(),
});

export const forecastGenerateSchema = z.object({
  restaurantId: z.string().uuid().optional(),
  horizonDays: z.union([z.literal(7), z.literal(14), z.literal(30)]).default(7),
});

export const chatRequestSchema = z.object({
  restaurantId: z.string().uuid().optional(),
  conversationId: z.string().uuid().nullable().optional(),
  message: z.string().trim().min(1).max(4000),
});

export const reportGenerateSchema = z.object({
  restaurantId: z.string().uuid().optional(),
  reportType: z.enum([
    "daily_waste",
    "weekly_waste",
    "monthly_waste",
    "ingredient_usage",
    "inventory",
    "menu_performance",
    "financial_loss",
    "sustainability",
  ]),
  periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const decisionActionSchema = z.object({
  restaurantId: z.string().uuid().optional(),
  notes: z.string().max(1000).optional(),
});

export const structuredRecommendationSchema = z.object({
  title: z.string().min(3).max(160),
  category: z.enum([
    "inventory",
    "waste_reduction",
    "demand",
    "menu",
    "anomaly",
    "cost",
    "sustainability",
  ]),
  description: z.string().min(5).max(1200),
  evidence: z.record(z.string(), z.unknown()).default({}),
  recommendation: z.string().min(5).max(1200),
  priority: z.enum(["critical", "high", "medium", "low"]),
  confidence: z.number().min(0).max(1).nullable(),
  estimated_impact: z.string().max(400),
  estimated_financial_impact: z.number().nullable().optional(),
  required_approval: z.boolean().default(true),
  source_module: z.string().min(2).max(80),
});

export const structuredRecommendationArraySchema = z.object({
  recommendations: z.array(structuredRecommendationSchema).max(12),
});

export type StructuredRecommendation = z.infer<typeof structuredRecommendationSchema>;

export function validateUploadedImageFile(file: File | null): {
  valid: boolean;
  error?: string;
} {
  if (!file) {
    return { valid: false, error: "Image file is required." };
  }
  if (
    !ALLOWED_IMAGE_MIME_TYPES.includes(
      file.type as (typeof ALLOWED_IMAGE_MIME_TYPES)[number]
    )
  ) {
    return {
      valid: false,
      error: "Unsupported image format. Please upload JPEG, PNG, or WebP.",
    };
  }
  if (file.size <= 0 || file.size > MAX_IMAGE_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: "Image size must be between 1 byte and 10 MB.",
    };
  }
  return { valid: true };
}
