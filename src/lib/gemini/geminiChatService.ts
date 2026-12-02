import type { Content, Part } from "@google/genai";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  enforceGeminiRateLimit,
  generateContentWithModelFallback,
  getGeminiClient,
  type GeminiUsageMetadata,
} from "@/lib/gemini/client";
import { TRAYTRACK_SYSTEM_PROMPT } from "@/lib/gemini/prompts";
import {
  ASSISTANT_TOOL_DECLARATIONS,
  executeApprovedAnalyticsTool,
} from "@/lib/gemini/tools";

export interface ChatTurnResult {
  reply: string;
  toolCallsExecuted: Array<{
    name: string;
    args: Record<string, unknown>;
    resultSummary: Record<string, unknown>;
  }>;
  usage: GeminiUsageMetadata;
}

export async function runGeminiAssistantTurn(params: {
  supabase: SupabaseClient;
  restaurantId: string;
  restaurantName: string;
  currency: string;
  userId: string;
  userMessage: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  onChunk?: (textDelta: string) => void;
}): Promise<ChatTurnResult> {
  await enforceGeminiRateLimit(params.restaurantId, params.userId, params.supabase);
  const { client, defaultModel, timeoutMs, maxOutputTokens } = getGeminiClient();
  const startedAt = Date.now();

  const systemInstruction = `${TRAYTRACK_SYSTEM_PROMPT}

Active authorized restaurant context:
- Restaurant: ${params.restaurantName}
- Currency: ${params.currency}
- Current UTC Date: ${new Date().toISOString().slice(0, 10)}

Always call the approved analytics tools to retrieve real data before answering operational, financial, waste, forecast, or inventory questions. If the tools show zero records, state clearly that no records exist yet for that period.`;

  const contents: Content[] = params.history.slice(-12).map((msg) => ({
    role: msg.role === "assistant" ? "model" : "user",
    parts: [{ text: msg.content }],
  }));
  contents.push({ role: "user", parts: [{ text: params.userMessage }] });

  const toolCallsExecuted: ChatTurnResult["toolCallsExecuted"] = [];
  let totalPromptTokens = 0;
  let totalCandidateTokens = 0;
  let usedModelId = defaultModel;

  // Up to 4 tool-calling rounds before final grounded synthesis
  for (let round = 0; round < 4; round++) {
    const { response, modelId } = await generateContentWithModelFallback({
      client,
      preferredModels: [usedModelId, defaultModel],
      contents,
      config: {
        systemInstruction,
        tools: [{ functionDeclarations: ASSISTANT_TOOL_DECLARATIONS }],
        temperature: 0.2,
        maxOutputTokens,
      },
      timeoutMs,
    });
    usedModelId = modelId;

    totalPromptTokens += response.usageMetadata?.promptTokenCount || 0;
    totalCandidateTokens += response.usageMetadata?.candidatesTokenCount || 0;

    const functionCalls = response.functionCalls;
    if (!functionCalls || functionCalls.length === 0) {
      const replyText =
        response.text?.trim() ||
        "I could not generate a grounded response from the available restaurant records.";
      if (params.onChunk) {
        params.onChunk(replyText);
      }
      return {
        reply: replyText,
        toolCallsExecuted,
        usage: {
          modelId: usedModelId,
          promptTokens: totalPromptTokens,
          candidatesTokens: totalCandidateTokens,
          totalTokens: totalPromptTokens + totalCandidateTokens,
          latencyMs: Date.now() - startedAt,
        },
      };
    }

    // Preserve exact model content parts (including Gemini 3.x thoughtSignature & call id)
    const rawModelParts = response.candidates?.[0]?.content?.parts;
    const modelParts: Part[] =
      rawModelParts && rawModelParts.length > 0
        ? rawModelParts
        : functionCalls.map((fc) => ({
            functionCall: {
              ...(fc.id ? { id: fc.id } : {}),
              name: fc.name || "",
              args: (fc.args || {}) as Record<string, unknown>,
            },
          }));
    contents.push({ role: "model", parts: modelParts });

    // Execute approved tools via RLS-scoped Supabase client
    const functionResponseParts: Part[] = [];
    for (const fc of functionCalls) {
      const toolName = fc.name || "";
      const toolArgs = (fc.args || {}) as Record<string, unknown>;
      const result = await executeApprovedAnalyticsTool(toolName, toolArgs, {
        supabase: params.supabase,
        restaurantId: params.restaurantId,
      });
      toolCallsExecuted.push({
        name: toolName,
        args: toolArgs,
        resultSummary: result,
      });
      functionResponseParts.push({
        functionResponse: {
          ...(fc.id ? { id: fc.id } : {}),
          name: toolName,
          response: result,
        },
      });
    }
    contents.push({ role: "user", parts: functionResponseParts });
  }

  const fallbackReply =
    "I gathered the relevant restaurant data, but the query required too many steps. Please ask a more specific question.";
  if (params.onChunk) params.onChunk(fallbackReply);
  return {
    reply: fallbackReply,
    toolCallsExecuted,
    usage: {
      modelId: defaultModel,
      promptTokens: totalPromptTokens,
      candidatesTokens: totalCandidateTokens,
      totalTokens: totalPromptTokens + totalCandidateTokens,
      latencyMs: Date.now() - startedAt,
    },
  };
}
