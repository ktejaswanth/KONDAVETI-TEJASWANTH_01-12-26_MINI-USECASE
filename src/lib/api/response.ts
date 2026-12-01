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
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "object" &&
          err !== null &&
          "message" in err &&
          typeof (err as { message: unknown }).message === "string"
        ? (err as { message: string }).message
        : "Internal server error";

  return NextResponse.json({ error: message }, { status: 500 });
}
