import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api/response";
import { generateStructuredGeminiResponse } from "@/lib/gemini/client";
import { executeApprovedAnalyticsTool } from "@/lib/gemini/tools";
import { requireRestaurantContext } from "@/lib/supabase/server";

const ALLOWED_HREFS = [
  "/inventory",
  "/waste",
  "/preparation-planner",
  "/forecasting",
  "/menu",
  "/ai-decision-center",
  "/sustainability",
  "/dashboard",
] as const;

const briefingSchema = z.object({
  headline: z.string().min(3).max(140),
  spokenSummary: z.string().min(10).max(900),
  status: z.enum(["good", "watch", "action"]),
  actions: z
    .array(
      z.object({
        title: z.string().min(2).max(90),
        detail: z.string().min(2).max(220),
        // Unknown or malformed links are dropped rather than failing the whole briefing
        href: z
          .string()
          .optional()
          .nullable()
          .transform((h) => {
            const clean = (h || "").trim().split(/[?#]/)[0];
            return (ALLOWED_HREFS as readonly string[]).includes(clean)
              ? (clean as (typeof ALLOWED_HREFS)[number])
              : undefined;
          }),
      })
    )
    .max(3),
});

export type AiBriefing = z.output<typeof briefingSchema> & {
  generatedAt: string;
  source: "gemini" | "rules";
  modelId?: string;
  /** Why the AI path was skipped, when source === "rules" */
  aiUnavailableReason?: string;
  facts: {
    wasteKg7d: number;
    wasteCost7d: number;
    lowStockCount: number;
    pendingDecisions: number;
    openAnomalies: number;
    topWastedDish: string | null;
    currency: string;
  };
};

const SYSTEM_INSTRUCTION = () => `You are "Tray", the AI kitchen assistant inside TrayTrack, a restaurant food-waste platform.
Write a short daily briefing for the restaurant manager using ONLY the numbers provided. Never invent figures.
Write numbers as digits with units and currency symbols (e.g. "10.1 kg", "₹59", "8 suggestions"), rounding money to whole units — the voice engine reads digits naturally.
Tone: a friendly, experienced human colleague talking out loud — warm, plain words, short sentences, no jargon, no markdown, no emojis.
"spokenSummary" will be read aloud by a text-to-speech voice: 2-4 sentences, under 70 words, mention the most important number or two, and end with the single most useful next step.
"headline": one punchy line under 12 words.
"status": "good" if waste and stock look healthy, "watch" if something is trending badly, "action" if stock-outs, critical anomalies or pending decisions need attention today.
"actions": up to 3 concrete next steps; "href" MUST be exactly one of: ${ALLOWED_HREFS.join(", ")}.
If there is little or no data, say so honestly and suggest logging today's waste and meals.
Return JSON: {"headline": string, "spokenSummary": string, "status": "good"|"watch"|"action", "actions": [{"title": string, "detail": string, "href": string}]}`;

// Briefings are cheap to show but not free to generate: cache per restaurant for a few minutes.
const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; value: AiBriefing }>();

function fallbackBriefing(facts: AiBriefing["facts"]): Omit<AiBriefing, "facts" | "generatedAt" | "source"> {
  const money = new Intl.NumberFormat("en", {
    style: "currency",
    currency: facts.currency || "USD",
    maximumFractionDigits: 0,
  }).format(facts.wasteCost7d);
  const hasData = facts.wasteKg7d > 0 || facts.lowStockCount > 0;
  const actions: AiBriefing["actions"] = [];
  if (facts.lowStockCount > 0)
    actions.push({
      title: `Restock ${facts.lowStockCount} low item${facts.lowStockCount > 1 ? "s" : ""}`,
      detail: "Some ingredients are at or below safety stock.",
      href: "/inventory",
    });
  if (facts.pendingDecisions > 0)
    actions.push({
      title: `Review ${facts.pendingDecisions} AI suggestion${facts.pendingDecisions > 1 ? "s" : ""}`,
      detail: "Recommendations are waiting for your approval.",
      href: "/ai-decision-center",
    });
  if (facts.topWastedDish)
    actions.push({
      title: `Check portions on ${facts.topWastedDish}`,
      detail: "It is the most wasted dish this week.",
      href: "/menu",
    });
  if (actions.length === 0)
    actions.push({
      title: "Log today's waste",
      detail: "A few entries a day is enough for the AI to spot patterns.",
      href: "/waste",
    });

  return {
    headline: hasData ? `${facts.wasteKg7d.toFixed(1)} kg wasted this week` : "Let's get some kitchen data in",
    spokenSummary: hasData
      ? `This week the kitchen threw away about ${facts.wasteKg7d.toFixed(1)} kilos of food, which cost roughly ${money}.${
          facts.topWastedDish ? ` ${facts.topWastedDish} is the dish we waste the most.` : ""
        }${facts.lowStockCount > 0 ? ` ${facts.lowStockCount} ingredients are running low.` : ""} My suggestion: ${actions[0].title.toLowerCase()}.`
      : "I don't have much data for this week yet. Log today's leftovers and meals served, and I'll start spotting patterns for you.",
    status: facts.lowStockCount > 0 || facts.openAnomalies > 0 ? "action" : facts.pendingDecisions > 0 ? "watch" : "good",
    actions: actions.slice(0, 3),
  };
}

/**
 * GET /api/v1/ai/briefing?restaurantId=...&refresh=1
 * Gemini-written, human-sounding daily briefing grounded in the restaurant's real data.
 */
export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const restaurantId = url.searchParams.get("restaurantId");
    const refresh = url.searchParams.get("refresh") === "1";
    const ctx = await requireRestaurantContext(restaurantId);

    const cacheKey = ctx.restaurantId;
    const hit = cache.get(cacheKey);
    if (!refresh && hit && Date.now() - hit.at < CACHE_TTL_MS) {
      return NextResponse.json(hit.value);
    }

    const toolCtx = { supabase: ctx.supabase, restaurantId: ctx.restaurantId };
    const [waste, inventory, financial, pending, anomalies] = await Promise.all([
      executeApprovedAnalyticsTool("get_waste_summary", { days: 7 }, toolCtx),
      executeApprovedAnalyticsTool("get_inventory_status", {}, toolCtx),
      executeApprovedAnalyticsTool("get_financial_summary", { days: 7 }, toolCtx),
      ctx.supabase
        .from("ai_recommendations")
        .select("id", { count: "exact", head: true })
        .eq("restaurant_id", ctx.restaurantId)
        .eq("status", "pending"),
      ctx.supabase
        .from("anomaly_events")
        .select("id", { count: "exact", head: true })
        .eq("restaurant_id", ctx.restaurantId)
        .gte("detected_at", new Date(Date.now() - 7 * 86400000).toISOString()),
    ]);

    const topDishes = (waste.topWastedDishes as Array<{ dish: string }> | undefined) || [];
    const lowItems = ((inventory.items as Array<{ name: string; status: string }> | undefined) || []).filter(
      (i) => i.status !== "adequate"
    );

    const facts: AiBriefing["facts"] = {
      wasteKg7d: Number(waste.totalWasteKg || 0),
      wasteCost7d: Number(waste.totalWasteCost || 0),
      lowStockCount: Number(inventory.lowOrCriticalCount || 0),
      pendingDecisions: pending.count || 0,
      openAnomalies: anomalies.count || 0,
      topWastedDish: topDishes[0]?.dish && topDishes[0].dish !== "Unassigned / Prep" ? topDishes[0].dish : null,
      currency: ctx.currency,
    };

    let result: AiBriefing;
    try {
      const { data, usage } = await generateStructuredGeminiResponse({
        restaurantId: ctx.restaurantId,
        userId: ctx.userId,
        supabase: ctx.supabase,
        systemInstruction: SYSTEM_INSTRUCTION(),
        prompt: `Restaurant: ${ctx.restaurantName} (currency ${ctx.currency}). Today is ${new Date().toDateString()}.

WASTE (last 7 days): ${JSON.stringify({ ...waste, topWastedDishes: topDishes.slice(0, 5) })}
SALES & LOSS (last 7 days): ${JSON.stringify(financial)}
LOW / OUT OF STOCK ITEMS (${lowItems.length}): ${JSON.stringify(lowItems.slice(0, 8))}
AI RECOMMENDATIONS PENDING APPROVAL: ${facts.pendingDecisions}
ANOMALIES DETECTED (last 7 days): ${facts.openAnomalies}`,
        schema: briefingSchema,
      });
      result = { ...data, facts, source: "gemini", modelId: usage.modelId, generatedAt: new Date().toISOString() };
    } catch (err) {
      const reason = err instanceof Error ? err.message.slice(0, 240) : "AI unavailable";
      console.warn("[AI briefing] Gemini path failed, using rule-based briefing:", reason);
      result = {
        ...fallbackBriefing(facts),
        facts,
        source: "rules",
        aiUnavailableReason: reason,
        generatedAt: new Date().toISOString(),
      };
    }

    cache.set(cacheKey, { at: Date.now(), value: result });
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
