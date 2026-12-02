import { NextResponse } from "next/server";
import { getIntegrationStatus } from "@/lib/env";

export async function GET() {
  const integrations = await getIntegrationStatus();
  const status = integrations.supabaseReachable ? "healthy" : "degraded";
  return NextResponse.json({
    service: "traytrack-api",
    version: "v1",
    status,
    integrations,
    timestamp: new Date().toISOString(),
  });
}
