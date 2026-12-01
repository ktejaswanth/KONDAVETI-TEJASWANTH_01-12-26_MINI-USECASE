import { NextResponse } from "next/server";
import { getIntegrationStatus } from "@/lib/env";

export async function GET() {
  const status = getIntegrationStatus();
  return NextResponse.json({
    service: "traytrack-api",
    version: "v1",
    integrations: status,
    timestamp: new Date().toISOString(),
  });
}
