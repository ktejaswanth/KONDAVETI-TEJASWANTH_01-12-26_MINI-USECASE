import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/response";
import { runGeminiAssistantTurn } from "@/lib/gemini/geminiChatService";
import { chatRequestSchema } from "@/lib/security/validation";
import { requireRestaurantContext } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  try {
    const body = chatRequestSchema.parse(await req.json());
    const ctx = await requireRestaurantContext(body.restaurantId);

    // Create or load authorized conversation
    let conversationId = body.conversationId || null;
    if (!conversationId) {
      const { data: conv, error: convErr } = await ctx.supabase
        .from("ai_conversations")
        .insert({
          restaurant_id: ctx.restaurantId,
          user_id: ctx.userId,
          title: body.message.slice(0, 60),
        })
        .select("id")
        .single();
      if (convErr) throw convErr;
      conversationId = conv.id;
    }

    // Load recent conversation history (RLS guarantees ownership)
    const { data: priorMessages } = await ctx.supabase
      .from("ai_messages")
      .select("role, content")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true })
      .limit(20);

    // Save user message
    await ctx.supabase.from("ai_messages").insert({
      restaurant_id: ctx.restaurantId,
      conversation_id: conversationId,
      role: "user",
      content: body.message,
    });

    const history = (priorMessages || [])
      .filter((m): m is { role: "user" | "assistant"; content: string } =>
        m.role === "user" || m.role === "assistant"
      );

    const streamWanted = req.headers.get("accept")?.includes("text/event-stream");

    if (streamWanted) {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          try {
            const turn = await runGeminiAssistantTurn({
              supabase: ctx.supabase,
              restaurantId: ctx.restaurantId,
              restaurantName: ctx.restaurantName,
              currency: ctx.currency,
              userId: ctx.userId,
              userMessage: body.message,
              history,
            });

            // Persist assistant message
            const { data: savedMsg } = await ctx.supabase
              .from("ai_messages")
              .insert({
                restaurant_id: ctx.restaurantId,
                conversation_id: conversationId,
                role: "assistant",
                content: turn.reply,
                tool_calls: turn.toolCallsExecuted,
                model_id: turn.usage.modelId,
                token_usage: turn.usage,
              })
              .select("*")
              .single();

            // Stream word chunks cleanly over SSE for smooth UI rendering
            const words = turn.reply.split(/(\s+)/);
            for (let i = 0; i < words.length; i += 4) {
              const chunk = words.slice(i, i + 4).join("");
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({ type: "delta", text: chunk })}\n\n`)
              );
            }

            const fallbackMsg = {
              id: crypto.randomUUID(),
              role: "assistant",
              content: turn.reply,
              tool_calls: turn.toolCallsExecuted,
              model_id: turn.usage.modelId,
              token_usage: turn.usage,
              created_at: new Date().toISOString(),
            };

            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  type: "done",
                  conversationId,
                  message: savedMsg || fallbackMsg,
                  toolCallsExecuted: turn.toolCallsExecuted,
                  usage: turn.usage,
                })}\n\n`
              )
            );
          } catch (err) {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  type: "error",
                  error: err instanceof Error ? err.message : "Assistant error",
                })}\n\n`
              )
            );
          } finally {
            controller.close();
          }
        },
      });

      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        },
      });
    }

    const turn = await runGeminiAssistantTurn({
      supabase: ctx.supabase,
      restaurantId: ctx.restaurantId,
      restaurantName: ctx.restaurantName,
      currency: ctx.currency,
      userId: ctx.userId,
      userMessage: body.message,
      history,
    });

    const { data: savedMsg } = await ctx.supabase
      .from("ai_messages")
      .insert({
        restaurant_id: ctx.restaurantId,
        conversation_id: conversationId,
        role: "assistant",
        content: turn.reply,
        tool_calls: turn.toolCallsExecuted,
        model_id: turn.usage.modelId,
        token_usage: turn.usage,
      })
      .select("*")
      .single();

    return NextResponse.json({
      conversationId,
      message: savedMsg,
      toolCallsExecuted: turn.toolCallsExecuted,
      usage: turn.usage,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
