import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { ApiAuthError } from "@/lib/supabase/server";

const UNAUTHORIZED_RESTAURANT_UUID = "00000000-0000-4000-8000-000000000099";

vi.mock("@/lib/supabase/server", async () => {
  const actual = await vi.importActual<typeof import("@/lib/supabase/server")>(
    "@/lib/supabase/server"
  );
  return {
    ...actual,
    requireRestaurantContext: vi.fn(async (requestedRestaurantId?: string | null) => {
      if (!requestedRestaurantId) {
        throw new actual.ApiAuthError("Authentication required.", 401);
      }
      if (requestedRestaurantId === UNAUTHORIZED_RESTAURANT_UUID) {
        throw new actual.ApiAuthError(
          "Forbidden: you do not have active access to this restaurant.",
          403
        );
      }
      throw new actual.ApiAuthError("Authentication required.", 401);
    }),
  };
});

import { GET as getWaste } from "@/app/api/v1/waste/route";
import { POST as approveDecision } from "@/app/api/v1/ai/decisions/[id]/approve/route";

describe("API Authentication & Tenant Isolation", () => {
  it("rejects unauthenticated requests to /api/v1/waste with 401", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/waste");
    const res = await getWaste(req);
    expect(res.status).toBe(401);
  });

  it("blocks cross-tenant restaurantId access with 403 Forbidden", async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/v1/waste?restaurantId=${UNAUTHORIZED_RESTAURANT_UUID}`
    );
    const res = await getWaste(req);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toMatch(/Forbidden/i);
  });

  it("enforces auth/role guard on AI recommendation approval endpoint", async () => {
    const req = new NextRequest(
      "http://localhost:3000/api/v1/ai/decisions/rec-1/approve",
      {
        method: "POST",
        body: JSON.stringify({ restaurantId: UNAUTHORIZED_RESTAURANT_UUID }),
      }
    );
    const res = await approveDecision(req, {
      params: Promise.resolve({ id: "rec-1" }),
    });
    expect(res.status).toBe(403);
    expect(ApiAuthError).toBeDefined();
  });
});
