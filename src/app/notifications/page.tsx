"use client";

import * as React from "react";
import Link from "next/link";
import { Bell, BellRing, Check, CheckCheck } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { useRestaurant } from "@/components/layout/RestaurantContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, LoadingState } from "@/components/ui/state-views";
import { useRestaurantRealtime } from "@/lib/hooks/useRestaurantRealtime";
import { formatDateTime } from "@/lib/utils";

interface NotificationRow {
  id: string;
  type: string;
  severity: "info" | "warning" | "critical";
  title: string;
  message: string;
  action_url: string | null;
  is_read: boolean;
  created_at: string;
}

function NotificationsContent() {
  const { activeRestaurant } = useRestaurant();
  const [items, setItems] = React.useState<NotificationRow[]>([]);
  const [loading, setLoading] = React.useState(true);

  const loadData = React.useCallback(async () => {
    if (!activeRestaurant) return;
    try {
      const res = await fetch(`/api/v1/notifications?restaurantId=${activeRestaurant.id}`, {
        cache: "no-store",
      });
      const json = await res.json();
      setItems(json.notifications || []);
    } finally {
      setLoading(false);
    }
  }, [activeRestaurant]);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!cancelled) await loadData();
    })();
    return () => {
      cancelled = true;
    };
  }, [loadData]);

  useRestaurantRealtime(activeRestaurant?.id, ["notifications"], loadData);

  async function markAllRead() {
    if (!activeRestaurant) return;
    await fetch("/api/v1/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restaurantId: activeRestaurant.id, markAll: true }),
    });
    await loadData();
  }

  async function markOneRead(notificationId: string) {
    if (!activeRestaurant) return;
    await fetch("/api/v1/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restaurantId: activeRestaurant.id, notificationId }),
    });
    await loadData();
  }

  async function scanInventoryAlerts() {
    if (!activeRestaurant) return;
    await fetch("/api/v1/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restaurantId: activeRestaurant.id, action: "scan_alerts" }),
    });
    await loadData();
  }

  return (
    <Card>
      <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
        <CardTitle>Restaurant Alerts & Activity</CardTitle>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={scanInventoryAlerts}>
            <BellRing className="h-3.5 w-3.5 text-amber-600" />
            Evaluate Stock Alerts
          </Button>
          {items.some((i) => !i.is_read) && (
            <Button variant="outline" size="sm" onClick={markAllRead}>
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all read
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <LoadingState />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Bell}
            title="All caught up"
            description="Low-stock warnings, anomaly alerts, and completed AI jobs appear here in real time."
          />
        ) : (
          <div className="divide-y divide-[#eef2ef]">
            {items.map((n) => (
              <div
                key={n.id}
                className={`flex flex-wrap items-center justify-between gap-3 py-3 ${
                  n.is_read ? "opacity-65" : ""
                }`}
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-900">{n.title}</span>
                    <Badge
                      variant={
                        n.severity === "critical"
                          ? "danger"
                          : n.severity === "warning"
                            ? "warning"
                            : "secondary"
                      }
                    >
                      {n.severity}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-600">{n.message}</p>
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-500">
                  <span>{formatDateTime(n.created_at)}</span>
                  {n.action_url && (
                    <Link
                      href={n.action_url}
                      className="text-emerald-700 font-medium hover:underline"
                    >
                      View
                    </Link>
                  )}
                  {!n.is_read && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => markOneRead(n.id)}
                      className="h-7 px-2 text-xs"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Read
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function NotificationsPage() {
  return (
    <AppShell
      title="Notifications"
      subtitle="Live operational alerts scoped to your active restaurant"
    >
      <NotificationsContent />
    </AppShell>
  );
}
