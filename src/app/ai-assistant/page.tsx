"use client";

import * as React from "react";
import {
  Bot,
  Check,
  Copy,
  Loader2,
  MessageSquarePlus,
  Send,
  Trash2,
  Wrench,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { useRestaurant } from "@/components/layout/RestaurantContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn, formatDateTime } from "@/lib/utils";

interface ConversationItem {
  id: string;
  title: string;
  updated_at: string;
}

interface ToolExecutionCard {
  name: string;
  args: Record<string, unknown>;
  resultSummary: Record<string, unknown>;
}

interface MessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  tool_calls?: ToolExecutionCard[];
  model_id?: string | null;
  created_at?: string;
}

const SUGGESTED_QUESTIONS = [
  "How much food was wasted today?",
  "Which dish generated the most waste this month?",
  "What was our total financial loss this week?",
  "Which ingredients are running low?",
  "Compare this week's waste with last week's.",
  "Generate a summary of restaurant performance.",
];

function ToolResultCard({ tc }: { tc: ToolExecutionCard }) {
  const summary = tc.resultSummary || {};
  const topDishes = Array.isArray(summary.topWastedDishes)
    ? (summary.topWastedDishes as Array<{ dish: string; wasteKg: number; wasteCost: number }>)
    : null;

  const scalarMetrics = Object.entries(summary)
    .filter(
      ([k, v]) =>
        (typeof v === "number" || typeof v === "string") &&
        k !== "available" &&
        k !== "forecastId"
    )
    .slice(0, 4);

  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5 text-[11px] space-y-2">
      <div className="flex items-center justify-between">
        <Badge variant="secondary" className="text-[10px]">
          <Wrench className="h-3 w-3 text-[#2ecc71]" />
          {tc.name}
        </Badge>
        <span className="text-[10px] text-slate-400">Authorized DB Data</span>
      </div>
      {scalarMetrics.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {scalarMetrics.map(([k, v]) => (
            <div key={k} className="rounded-lg bg-black/30 px-2 py-1 border border-white/10">
              <div className="text-[10px] text-slate-400 truncate">{k}</div>
              <div className="font-semibold text-white tabular-nums">{String(v)}</div>
            </div>
          ))}
        </div>
      )}
      {topDishes && topDishes.length > 0 && (
        <div className="space-y-1">
          {topDishes.slice(0, 4).map((d, i) => (
            <div key={i} className="flex items-center justify-between text-slate-200">
              <span className="truncate pr-2">{d.dish}</span>
              <span className="font-semibold tabular-nums">{d.wasteKg} kg</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AssistantContent() {
  const { activeRestaurant } = useRestaurant();
  const [conversations, setConversations] = React.useState<ConversationItem[]>([]);
  const [activeConvId, setActiveConvId] = React.useState<string | null>(null);
  const [messages, setMessages] = React.useState<MessageItem[]>([]);
  const [input, setInput] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const loadConversations = React.useCallback(
    async (convId?: string | null) => {
      if (!activeRestaurant) return;
      try {
        const qs = new URLSearchParams({ restaurantId: activeRestaurant.id });
        if (convId) qs.set("conversationId", convId);
        const res = await fetch(`/api/v1/ai/conversations?${qs.toString()}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load chat history");
        setConversations(json.conversations || []);
        if (convId !== null) {
          setActiveConvId(json.activeConversationId || null);
          setMessages(json.messages || []);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to load history");
      }
    },
    [activeRestaurant]
  );

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!cancelled) await loadConversations(undefined);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadConversations]);

  function startNewConversation() {
    setActiveConvId(null);
    setMessages([]);
    setError(null);
  }

  async function deleteConversation(id: string) {
    if (!activeRestaurant) return;
    await fetch(
      `/api/v1/ai/conversations?restaurantId=${activeRestaurant.id}&conversationId=${id}`,
      { method: "DELETE" }
    );
    if (activeConvId === id) {
      startNewConversation();
    }
    await loadConversations(null);
  }

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || !activeRestaurant || sending) return;
    setSending(true);
    setError(null);
    setInput("");

    const tempUserId = `u-${crypto.randomUUID()}`;
    const tempAiId = `a-${crypto.randomUUID()}`;

    setMessages((prev) => [
      ...prev,
      { id: tempUserId, role: "user", content: trimmed },
      { id: tempAiId, role: "assistant", content: "" },
    ]);

    try {
      const res = await fetch("/api/v1/ai/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          restaurantId: activeRestaurant.id,
          conversationId: activeConvId,
          message: trimmed,
        }),
      });

      if (!res.ok || !res.body) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || "Assistant request failed");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";

        for (const evt of events) {
          const line = evt.trim();
          if (!line.startsWith("data:")) continue;
          const payload = JSON.parse(line.slice(5).trim());
          if (payload.type === "delta") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAiId ? { ...m, content: m.content + payload.text } : m
              )
            );
          } else if (payload.type === "done") {
            setActiveConvId(payload.conversationId);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAiId
                  ? {
                      ...m,
                      ...(payload.message || {}),
                      content: payload.message?.content || m.content,
                      tool_calls: payload.toolCallsExecuted,
                    }
                  : m
              )
            );
            await loadConversations(null);
          } else if (payload.type === "error") {
            throw new Error(payload.error);
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to reach Gemini assistant");
      setMessages((prev) => prev.filter((m) => m.id !== tempAiId));
    } finally {
      setSending(false);
    }
  }

  function handleCopy(id: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-12 h-[calc(100vh-11rem)] min-h-[540px]">
      <Card className="lg:col-span-3 flex flex-col overflow-hidden">
        <div className="p-3 border-b border-white/10">
          <Button onClick={startNewConversation} size="sm" className="w-full">
            <MessageSquarePlus className="h-4 w-4" />
            New Conversation
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {conversations.length === 0 ? (
            <p className="p-3 text-xs text-slate-400">No conversations yet.</p>
          ) : (
            conversations.map((c) => (
              <div
                key={c.id}
                className={cn(
                  "flex items-center justify-between rounded-xl px-2.5 py-2 text-xs transition-colors",
                  activeConvId === c.id
                    ? "bg-[#2ecc71]/15 text-[#86efac] font-medium border border-[#2ecc71]/35"
                    : "text-slate-300 hover:bg-white/[0.06]"
                )}
              >
                <button
                  type="button"
                  onClick={() => loadConversations(c.id)}
                  className="flex-1 text-left truncate cursor-pointer"
                >
                  <div className="truncate">{c.title}</div>
                  <div className="text-[10px] text-slate-400">
                    {formatDateTime(c.updated_at)}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => deleteConversation(c.id)}
                  className="ml-1 rounded p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                  title="Clear conversation"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </Card>

      <Card className="lg:col-span-9 flex flex-col overflow-hidden">
        <CardContent className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center space-y-5 py-8">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#2ecc71]/35 bg-[#2ecc71]/15 text-[#2ecc71]">
                <Bot className="h-6 w-6" />
              </div>
              <div className="max-w-md space-y-1">
                <h2 className="text-base font-semibold text-white">
                  TrayTrack AI Restaurant Assistant
                </h2>
                <p className="text-xs text-slate-400">
                  Powered by Google Gemini with controlled, restaurant-scoped database tools. Ask about waste, costs, low stock, or forecasts.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 max-w-2xl">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => sendMessage(q)}
                    className="rounded-full border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs text-slate-200 hover:border-[#2ecc71]/60 hover:text-[#86efac] transition-colors cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={cn(
                  "flex flex-col gap-1.5",
                  m.role === "user" ? "items-end" : "items-start"
                )}
              >
                <div
                  className={cn(
                    "max-w-3xl rounded-2xl px-4 py-3 text-sm leading-relaxed space-y-3",
                    m.role === "user"
                      ? "bg-[#2ecc71]/20 border border-[#2ecc71]/35 text-white"
                      : "border border-white/10 bg-white/[0.04] text-slate-100"
                  )}
                >
                  {m.content ? (
                    <div className="whitespace-pre-wrap">{m.content}</div>
                  ) : (
                    <span className="inline-flex items-center gap-2 text-xs text-slate-400">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2ecc71]" />
                      Querying authorized restaurant data...
                    </span>
                  )}

                  {m.role === "assistant" && m.tool_calls && m.tool_calls.length > 0 && (
                    <div className="pt-2 border-t border-white/10 space-y-2">
                      {m.tool_calls.map((tc, idx) => (
                        <ToolResultCard key={idx} tc={tc} />
                      ))}
                    </div>
                  )}
                </div>

                {m.role === "assistant" && m.content && (
                  <button
                    type="button"
                    onClick={() => handleCopy(m.id, m.content)}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 px-1 cursor-pointer"
                  >
                    {copiedId === m.id ? (
                      <>
                        <Check className="h-3 w-3 text-[#2ecc71]" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy response
                      </>
                    )}
                  </button>
                )}
              </div>
            ))
          )}
        </CardContent>

        {error && (
          <div className="mx-4 mb-2 rounded-xl border border-red-500/35 bg-red-950/35 px-3 py-2 text-xs text-red-200">
            {error}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="border-t border-white/10 p-3 flex items-center gap-2 bg-[#0a100d]/85"
        >
          <Input
            placeholder="Ask TrayTrack AI about your restaurant's waste, inventory, or forecasts..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending}
          />
          <Button type="submit" disabled={sending || !input.trim()}>
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Send
          </Button>
        </form>
      </Card>
    </div>
  );
}

export default function AiAssistantPage() {
  return (
    <AppShell
      title="AI Restaurant Assistant"
      subtitle="Natural-language operational intelligence grounded in your authorized Supabase records"
    >
      <AssistantContent />
    </AppShell>
  );
}
