import { NextResponse } from "next/server";
import { ApiAuthError } from "@/lib/supabase/server";
import { GeminiServiceError } from "@/lib/gemini/client";
import { MLServiceError } from "@/lib/ml/client";
import { ZodError } from "zod";

export function handleApiError(err: unknown) {
  if (err instanceof ApiAuthError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  if (err instanceof GeminiServiceError) {
    return NextResponse.json(
      { error: err.message, code: err.code },
      { status: err.status }
    );
  }
  if (err instanceof MLServiceError) {
    return NextResponse.json(
      { error: err.message, code: "ML_SERVICE_ERROR" },
      { status: err.status }
    );
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        error: "Validation failed",
        details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
      { status: 400 }
    );
  }

  console.error("[TrayTrack API Error]", err);
  let message = "Internal server error";
  if (err instanceof Error) {
    message = err.message || err.name || message;
  } else if (typeof err === "string" && err.trim()) {
    message = err.trim();
  } else if (typeof err === "object" && err !== null) {
    const rec = err as Record<string, unknown>;
    const candidate =
      (typeof rec.message === "string" && rec.message.trim()) ||
      (typeof rec.error_description === "string" && rec.error_description.trim()) ||
      (typeof rec.msg === "string" && rec.msg.trim()) ||
      (typeof rec.error === "string" && rec.error.trim()) ||
      (typeof rec.details === "string" && rec.details.trim()) ||
      (typeof rec.hint === "string" && rec.hint.trim()) ||
      (typeof rec.code === "string" && rec.code.trim() ? `Database error (${rec.code})` : "");
    if (candidate) {
      message = candidate;
    }
  }

  return NextResponse.json({ error: message }, { status: 500 });
}
