"use client";

import * as React from "react";
import { Save, Shield, Users } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { useRestaurant } from "@/components/layout/RestaurantContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";

interface TeamMember {
  id: string;
  role: string;
  status: string;
  profiles?: { id: string; email: string; full_name: string };
}

function SettingsContent() {
  const { activeRestaurant, refreshContext } = useRestaurant();
  const [name, setName] = React.useState("");
  const [currency, setCurrency] = React.useState("USD");
  const [wasteTarget, setWasteTarget] = React.useState("150");
  const [co2Factor, setCo2Factor] = React.useState("2.5");
  const [members, setMembers] = React.useState<TeamMember[]>([]);
  const [health, setHealth] = React.useState<Record<string, unknown> | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [msg, setMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!activeRestaurant) return;
    setName(activeRestaurant.name);
    setCurrency(activeRestaurant.currency);
    setWasteTarget(String(activeRestaurant.monthly_waste_target_kg ?? 150));

    Promise.all([
      fetch(`/api/v1/team?restaurantId=${activeRestaurant.id}`).then((r) => r.json()),
      fetch("/api/v1/health").then((r) => r.json()),
    ]).then(([teamJson, healthJson]) => {
      setMembers(teamJson.members || []);
      setHealth(healthJson.integrations || null);
    });
  }, [activeRestaurant]);

  async function handleSaveRestaurant(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRestaurant) return;
    setSaving(true);
    setMsg(null);
    const res = await fetch("/api/v1/restaurants", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        restaurantId: activeRestaurant.id,
        name,
        currency,
        monthly_waste_target_kg: Number(wasteTarget),
        co2e_factor_kg_per_kg_waste: Number(co2Factor),
      }),
    });
    setSaving(false);
    if (res.ok) {
      setMsg("Restaurant settings saved.");
      await refreshContext();
    } else {
      const json = await res.json();
      setMsg(json.error || "Unable to save settings");
    }
  }

  async function handleRoleChange(memberId: string, role: string) {
    if (!activeRestaurant) return;
    const res = await fetch("/api/v1/team", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        restaurantId: activeRestaurant.id,
        memberId,
        role,
      }),
    });
    if (res.ok) {
      const teamJson = await fetch(`/api/v1/team?restaurantId=${activeRestaurant.id}`).then(
        (r) => r.json()
      );
      setMembers(teamJson.members || []);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Restaurant Configuration</CardTitle>
            <CardDescription>
              Targets and sustainability factors (Owner / Manager role required)
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveRestaurant} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Restaurant Name
                </label>
                <Input value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Currency
                  </label>
                  <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="GBP">GBP</option>
                    <option value="INR">INR</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Waste Target (kg)
                  </label>
                  <Input
                    type="number"
                    value={wasteTarget}
                    onChange={(e) => setWasteTarget(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    CO2e Factor
                  </label>
                  <Input
                    type="number"
                    step="0.1"
                    value={co2Factor}
                    onChange={(e) => setCo2Factor(e.target.value)}
                  />
                </div>
              </div>
              {msg && <p className="text-xs text-emerald-700">{msg}</p>}
              <Button type="submit" disabled={saving}>
                <Save className="h-4 w-4" />
                {saving ? "Saving..." : "Save Configuration"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-emerald-600" />
              Platform Integration Status
            </CardTitle>
            <CardDescription>Live server readiness without exposing credentials</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {health ? (
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-lg border p-3 flex items-center justify-between">
                  <span>Supabase Auth & DB</span>
                  <Badge variant={health.supabaseConfigured ? "success" : "danger"}>
                    {health.supabaseConfigured ? "Configured" : "Unconfigured"}
                  </Badge>
                </div>
                <div className="rounded-lg border p-3 flex items-center justify-between">
                  <span>Google Gemini API</span>
                  <Badge variant={health.geminiConfigured ? "success" : "warning"}>
                    {health.geminiConfigured ? "Configured" : "Missing Key"}
                  </Badge>
                </div>
                <div className="rounded-lg border p-3 flex items-center justify-between">
                  <span>Primary Gemini Model</span>
                  <Badge variant="outline">{String(health.geminiModel)}</Badge>
                </div>
                <div className="rounded-lg border p-3 flex items-center justify-between">
                  <span>Python FastAPI ML</span>
                  <Badge variant={health.mlServiceConfigured ? "success" : "warning"}>
                    {health.mlServiceConfigured ? "Configured" : "Missing URL"}
                  </Badge>
                </div>
              </div>
            ) : (
              <p className="text-slate-500">Checking integrations...</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-600" />
            Team Management
          </CardTitle>
          <CardDescription>
            Role-based access control enforced by Supabase PostgreSQL RLS
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="divide-y divide-[#eef2ef]">
            {members.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <div className="font-medium text-slate-900">
                    {m.profiles?.full_name || m.profiles?.email || "Team Member"}
                  </div>
                  <div className="text-xs text-slate-500">{m.profiles?.email}</div>
                </div>
                <div className="flex items-center gap-2">
                  <Select
                    value={m.role}
                    onChange={(e) => handleRoleChange(m.id, e.target.value)}
                    className="w-40 text-xs"
                  >
                    <option value="owner">Owner</option>
                    <option value="manager">Manager</option>
                    <option value="chef">Chef</option>
                    <option value="kitchen_staff">Kitchen Staff</option>
                    <option value="inventory_manager">Inventory Manager</option>
                  </Select>
                  <Badge variant="success">{m.status}</Badge>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <AppShell
      title="Settings & Team"
      subtitle="Configure restaurant targets, team roles, and integration status"
    >
      <SettingsContent />
    </AppShell>
  );
}
