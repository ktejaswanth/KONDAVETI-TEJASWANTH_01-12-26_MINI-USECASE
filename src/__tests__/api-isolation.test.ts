import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { ApiAuthError } from "@/lib/supabase/server";

const UNAUTHORIZED_RESTAURANT_UUID = "00000000-0000-4000-8000-000000000099";
const KITCHEN_STAFF_RESTAURANT_UUID = "00000000-0000-4000-8000-000000000055";

vi.mock("@/lib/supabase/server", async () => {
  const actual = await vi.importActual<typeof import("@/lib/supabase/server")>(
    "@/lib/supabase/server"
  );
  return {
    ...actual,
    requireRestaurantContext: vi.fn(
      async (requestedRestaurantId?: string | null, allowedRoles?: string[]) => {
        if (!requestedRestaurantId) {
          throw new actual.ApiAuthError("Authentication required.", 401);
        }
        if (requestedRestaurantId === UNAUTHORIZED_RESTAURANT_UUID) {
          throw new actual.ApiAuthError(
            "Forbidden: you do not have active access to this restaurant.",
            403
          );
        }
        if (
          requestedRestaurantId === KITCHEN_STAFF_RESTAURANT_UUID &&
          allowedRoles &&
          !allowedRoles.includes("kitchen_staff")
        ) {
          throw new actual.ApiAuthError(
            `Forbidden: requires one of roles [${allowedRoles.join(", ")}].`,
            403
          );
        }
        throw new actual.ApiAuthError("Authentication required.", 401);
      }
    ),
  };
});

import { GET as getWaste, PATCH as patchWaste, DELETE as deleteWaste } from "@/app/api/v1/waste/route";
import { PATCH as patchMenu, DELETE as deleteMenu } from "@/app/api/v1/menu/route";
import { PATCH as patchIng, DELETE as deleteIng } from "@/app/api/v1/ingredients/route";
import { POST as postTeam } from "@/app/api/v1/team/route";
import { POST as adjustInv } from "@/app/api/v1/inventory/adjust/route";
import { POST as chatPost } from "@/app/api/v1/ai/chat/route";
import { POST as approveDecision } from "@/app/api/v1/ai/decisions/[id]/approve/route";
import { POST as generateReport } from "@/app/api/v1/reports/generate/route";

describe("API Authentication & Tenant Isolation", () => {
  it("rejects unauthenticated requests to /api/v1/waste with 401", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/waste");
    const res = await getWaste(req);
    expect(res.status).toBe(401);
  });

  it("blocks cross-tenant restaurantId access across waste GET/PATCH/DELETE", async () => {
    const getRes = await getWaste(
      new NextRequest(`http://localhost:3000/api/v1/waste?restaurantId=${UNAUTHORIZED_RESTAURANT_UUID}`)
    );
    expect(getRes.status).toBe(403);

    const patchRes = await patchWaste(
      new NextRequest("http://localhost:3000/api/v1/waste", {
        method: "PATCH",
        body: JSON.stringify({
          restaurantId: UNAUTHORIZED_RESTAURANT_UUID,
          id: "00000000-0000-4000-8000-000000000001",
          quantityWastedKg: 2.5,
        }),
      })
    );
    expect(patchRes.status).toBe(403);

    const delRes = await deleteWaste(
      new NextRequest(
        `http://localhost:3000/api/v1/waste?id=00000000-0000-4000-8000-000000000001&restaurantId=${UNAUTHORIZED_RESTAURANT_UUID}`,
        { method: "DELETE" }
      )
    );
    expect(delRes.status).toBe(403);
  });

  it("blocks cross-tenant access on menu, ingredients, team, inventory, chat, and reports", async () => {
    const menuRes = await patchMenu(
      new NextRequest("http://localhost:3000/api/v1/menu", {
        method: "PATCH",
        body: JSON.stringify({
          restaurantId: UNAUTHORIZED_RESTAURANT_UUID,
          id: "00000000-0000-4000-8000-000000000001",
          sellingPrice: 12,
        }),
      })
    );
    expect(menuRes.status).toBe(403);

    const menuDel = await deleteMenu(
      new NextRequest(
        `http://localhost:3000/api/v1/menu?id=00000000-0000-4000-8000-000000000001&restaurantId=${UNAUTHORIZED_RESTAURANT_UUID}`,
        { method: "DELETE" }
      )
    );
    expect(menuDel.status).toBe(403);

    const ingRes = await patchIng(
      new NextRequest("http://localhost:3000/api/v1/ingredients", {
        method: "PATCH",
        body: JSON.stringify({
          restaurantId: UNAUTHORIZED_RESTAURANT_UUID,
          id: "00000000-0000-4000-8000-000000000001",
          unitCost: 5,
        }),
      })
    );
    expect(ingRes.status).toBe(403);

    const ingDel = await deleteIng(
      new NextRequest(
        `http://localhost:3000/api/v1/ingredients?id=00000000-0000-4000-8000-000000000001&restaurantId=${UNAUTHORIZED_RESTAURANT_UUID}`,
        { method: "DELETE" }
      )
    );
    expect(ingDel.status).toBe(403);

    const teamRes = await postTeam(
      new NextRequest("http://localhost:3000/api/v1/team", {
        method: "POST",
        body: JSON.stringify({
          restaurantId: UNAUTHORIZED_RESTAURANT_UUID,
          email: "intruder@example.com",
          role: "manager",
        }),
      })
    );
    expect(teamRes.status).toBe(403);

    const invRes = await adjustInv(
      new NextRequest("http://localhost:3000/api/v1/inventory/adjust", {
        method: "POST",
        body: JSON.stringify({
          restaurantId: UNAUTHORIZED_RESTAURANT_UUID,
          ingredientId: "00000000-0000-4000-8000-000000000001",
          newQuantity: 10,
          reason: "recount",
        }),
      })
    );
    expect(invRes.status).toBe(403);

    const chatRes = await chatPost(
      new NextRequest("http://localhost:3000/api/v1/ai/chat", {
        method: "POST",
        body: JSON.stringify({
          restaurantId: UNAUTHORIZED_RESTAURANT_UUID,
          message: "Show waste",
        }),
      })
    );
    expect(chatRes.status).toBe(403);

    const repRes = await generateReport(
      new NextRequest("http://localhost:3000/api/v1/reports/generate", {
        method: "POST",
        body: JSON.stringify({
          restaurantId: UNAUTHORIZED_RESTAURANT_UUID,
          reportType: "weekly_waste",
          periodStart: "2026-11-01",
          periodEnd: "2026-11-07",
        }),
      })
    );
    expect(repRes.status).toBe(403);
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

  it("blocks unauthorized kitchen_staff role from admin/chef routes with 403", async () => {
    const teamRes = await postTeam(
      new NextRequest("http://localhost:3000/api/v1/team", {
        method: "POST",
        body: JSON.stringify({
          restaurantId: KITCHEN_STAFF_RESTAURANT_UUID,
          email: "newstaff@example.com",
          role: "manager",
        }),
      })
    );
    expect(teamRes.status).toBe(403);

    const menuRes = await patchMenu(
      new NextRequest("http://localhost:3000/api/v1/menu", {
        method: "PATCH",
        body: JSON.stringify({
          restaurantId: KITCHEN_STAFF_RESTAURANT_UUID,
          id: "00000000-0000-4000-8000-000000000001",
          sellingPrice: 15,
        }),
      })
    );
    expect(menuRes.status).toBe(403);

    const approveRes = await approveDecision(
      new NextRequest("http://localhost:3000/api/v1/ai/decisions/rec-1/approve", {
        method: "POST",
        body: JSON.stringify({ restaurantId: KITCHEN_STAFF_RESTAURANT_UUID }),
      }),
      { params: Promise.resolve({ id: "rec-1" }) }
    );
    expect(approveRes.status).toBe(403);
  });
});
