import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api/response";
import { requireRestaurantContext } from "@/lib/supabase/server";

export async function GET(req: NextRequest) {
  try {
    const restaurantId = req.nextUrl.searchParams.get("restaurantId");
    const conversationId = req.nextUrl.searchParams.get("conversationId");
    const ctx = await requireRestaurantContext(restaurantId);

    const { data: conversations, error } = await ctx.supabase
      .from("ai_conversations")
      .select("*")
      .eq("restaurant_id", ctx.restaurantId)
      .eq("user_id", ctx.userId)
      .order("updated_at", { ascending: false })
      .limit(30);

    if (error) throw error;

    let messages: unknown[] = [];
    const targetConvId = conversationId || conversations?.[0]?.id;
    if (targetConvId) {
      const { data: msgs } = await ctx.supabase
        .from("ai_messages")
        .select("*")
        .eq("conversation_id", targetConvId)
        .order("created_at", { ascending: true })
        .limit(100);
      messages = msgs || [];
    }

    return NextResponse.json({
      conversations: conversations || [],
      activeConversationId: targetConvId || null,
      messages,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const restaurantId = req.nextUrl.searchParams.get("restaurantId");
    const conversationId = req.nextUrl.searchParams.get("conversationId");
    const ctx = await requireRestaurantContext(restaurantId);

    if (!conversationId) {
      return NextResponse.json({ error: "conversationId required" }, { status: 400 });
    }

    const { error } = await ctx.supabase
      .from("ai_conversations")
      .delete()
      .eq("id", conversationId)
      .eq("restaurant_id", ctx.restaurantId)
      .eq("user_id", ctx.userId);

    if (error) throw error;
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
