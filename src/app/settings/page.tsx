"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Building2, PlayCircle, Plus, Save, Shield, Trash2, UserPlus, Users, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { useRestaurant } from "@/components/layout/RestaurantContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { VoiceSettingsCard } from "@/components/settings/VoiceSettingsCard";

interface TeamMember {
  id: string;
  role: string;
  status: string;
  profiles?: { id: string; email: string; full_name: string };
}

function SettingsContent() {
  const router = useRouter();
  const { activeRestaurant, refreshContext, startTour } = useRestaurant();
  const [name, setName] = React.useState("");
  const [currency, setCurrency] = React.useState("USD");
  const [wasteTarget, setWasteTarget] = React.useState("150");
  const [co2Factor, setCo2Factor] = React.useState("2.5");
  const [members, setMembers] = React.useState<TeamMember[]>([]);
  const [health, setHealth] = React.useState<Record<string, unknown> | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [msg, setMsg] = React.useState<string | null>(null);

  // Add member form
  const [inviteEmail, setInviteEmail] = React.useState("");
  const [inviteRole, setInviteRole] = React.useState("chef");
  const [teamMsg, setTeamMsg] = React.useState<string | null>(null);

  // Create extra restaurant modal
  const [showCreateRest, setShowCreateRest] = React.useState(false);
  const [newRestName, setNewRestName] = React.useState("");
  const [newRestCurrency, setNewRestCurrency] = React.useState("USD");

  React.useEffect(() => {
    if (!activeRestaurant) return;
    let cancelled = false;
    (async () => {
      const [teamJson, healthJson] = await Promise.all([
        fetch(`/api/v1/team?restaurantId=${activeRestaurant.id}`).then((r) => r.json()),
        fetch("/api/v1/health").then((r) => r.json()),
      ]);
      if (cancelled) return;
      setName(activeRestaurant.name);
      setCurrency(activeRestaurant.currency);
      setWasteTarget(String(activeRestaurant.monthly_waste_target_kg ?? 150));
      setMembers(teamJson.members || []);
      setHealth(healthJson.integrations || null);
    })();
    return () => {
      cancelled = true;
    };
  }, [activeRestaurant]);

  async function reloadTeam() {
    if (!activeRestaurant) return;
    const teamJson = await fetch(`/api/v1/team?restaurantId=${activeRestaurant.id}`).then(
      (r) => r.json()
    );
    setMembers(teamJson.members || []);
  }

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

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRestaurant) return;
    setTeamMsg(null);
    const res = await fetch("/api/v1/team", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        restaurantId: activeRestaurant.id,
        email: inviteEmail,
        role: inviteRole,
      }),
    });
    const json = await res.json();
    if (res.ok) {
      setInviteEmail("");
      setTeamMsg("Team member added successfully.");
      await reloadTeam();
    } else {
      setTeamMsg(json.error || "Unable to add team member");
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
    if (res.ok) await reloadTeam();
  }

  async function handleRemoveMember(memberId: string) {
    if (!activeRestaurant) return;
    const res = await fetch(
      `/api/v1/team?restaurantId=${activeRestaurant.id}&memberId=${memberId}`,
      { method: "DELETE" }
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setTeamMsg(json.error || "Unable to remove member");
      return;
    }
    await reloadTeam();
  }

  async function handleCreateAnotherRestaurant(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/v1/restaurants", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newRestName, currency: newRestCurrency }),
    });
    if (res.ok) {
      setShowCreateRest(false);
      setNewRestName("");
      await refreshContext();
    }
  }

  const canManageAdmin =
    activeRestaurant && ["owner", "manager"].includes(activeRestaurant.memberRole);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            startTour(0);
            router.push("/");
          }}
        >
          <PlayCircle className="h-3.5 w-3.5 text-[#2ecc71]" />
          Replay Guided Tour
        </Button>
        <Button variant="outline" size="sm" onClick={() => setShowCreateRest(true)}>
          <Building2 className="h-3.5 w-3.5 text-[#2ecc71]" />
          Add Another Restaurant
        </Button>
      </div>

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
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Restaurant Name
                </label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={!canManageAdmin}
                  required
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Currency
                  </label>
                  <Select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    disabled={!canManageAdmin}
                  >
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="GBP">GBP</option>
                    <option value="INR">INR</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Waste Target (kg)
                  </label>
                  <Input
                    type="number"
                    value={wasteTarget}
                    onChange={(e) => setWasteTarget(e.target.value)}
                    disabled={!canManageAdmin}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    CO2e Factor
                  </label>
                  <Input
                    type="number"
                    step="0.1"
                    value={co2Factor}
                    onChange={(e) => setCo2Factor(e.target.value)}
                    disabled={!canManageAdmin}
                  />
                </div>
              </div>
              {msg && <p className="text-xs text-[#86efac]">{msg}</p>}
              {canManageAdmin && (
                <Button type="submit" disabled={saving}>
                  <Save className="h-4 w-4" />
                  {saving ? "Saving..." : "Save Configuration"}
                </Button>
              )}
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-[#2ecc71]" />
              Platform Integration Status
            </CardTitle>
            <CardDescription>Live server readiness without exposing credentials</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {health ? (
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3 flex items-center justify-between">
                  <span>Supabase Auth & DB</span>
                  <Badge
                    variant={
                      health.supabaseReachable
                        ? "success"
                        : health.supabaseConfigured
                          ? "warning"
                          : "danger"
                    }
                  >
                    {health.supabaseReachable
                      ? "Reachable"
                      : health.supabaseConfigured
                        ? "Unavailable"
                        : "Unconfigured"}
                  </Badge>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3 flex items-center justify-between">
                  <span>Google Gemini API</span>
                  <Badge
                    variant={
                      health.geminiReachable
                        ? "success"
                        : health.geminiConfigured
                          ? "warning"
                          : "danger"
                    }
                  >
                    {health.geminiReachable
                      ? "Reachable"
                      : health.geminiConfigured
                        ? "Unavailable"
                        : "Missing Key"}
                  </Badge>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3 flex items-center justify-between">
                  <span>Primary Gemini Model</span>
                  <Badge variant="outline">{String(health.geminiModel)}</Badge>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3 flex items-center justify-between">
                  <span>Python FastAPI ML</span>
                  <Badge
                    variant={
                      health.mlServiceReachable
                        ? "success"
                        : health.mlServiceConfigured
                          ? "warning"
                          : "danger"
                    }
                  >
                    {health.mlServiceReachable
                      ? "Reachable"
                      : health.mlServiceConfigured
                        ? "Unavailable"
                        : "Unconfigured"}
                  </Badge>
                </div>
              </div>
            ) : (
              <p className="text-slate-500">Checking integrations...</p>
            )}
          </CardContent>
        </Card>
      </div>

      <VoiceSettingsCard />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#2ecc71]" />
            Team Management
          </CardTitle>
          <CardDescription>
            Role-based access control enforced by Supabase PostgreSQL RLS
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {canManageAdmin && (
            <form onSubmit={handleAddMember} className="flex flex-wrap gap-2 pb-3 border-b border-white/10">
              <Input
                type="email"
                required
                placeholder="Registered user email (e.g. chef@kitchen.com)"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                className="flex-1 min-w-[220px]"
              />
              <Select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value)}
                className="w-44"
              >
                <option value="manager">Manager</option>
                <option value="chef">Chef</option>
                <option value="kitchen_staff">Kitchen Staff</option>
                <option value="inventory_manager">Inventory Manager</option>
              </Select>
              <Button type="submit" size="sm">
                <UserPlus className="h-4 w-4" />
                Add Team Member
              </Button>
            </form>
          )}
          {teamMsg && <p className="text-xs text-slate-300">{teamMsg}</p>}

          <div className="divide-y divide-white/10">
            {members.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <div className="font-medium text-white">
                    {m.profiles?.full_name || m.profiles?.email || "Team Member"}
                  </div>
                  <div className="text-xs text-slate-400">{m.profiles?.email}</div>
                </div>
                <div className="flex items-center gap-2">
                  <Select
                    value={m.role}
                    disabled={!canManageAdmin}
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
                  {canManageAdmin && (
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(m.id)}
                      className="rounded p-1 text-slate-400 hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
                      title="Remove member"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {showCreateRest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <Card className="w-full max-w-md">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Create Another Restaurant</CardTitle>
              <Button variant="ghost" size="icon" onClick={() => setShowCreateRest(false)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateAnotherRestaurant} className="space-y-3">
                <Input
                  required
                  placeholder="Restaurant Name"
                  value={newRestName}
                  onChange={(e) => setNewRestName(e.target.value)}
                />
                <Select
                  value={newRestCurrency}
                  onChange={(e) => setNewRestCurrency(e.target.value)}
                >
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                  <option value="INR">INR (₹)</option>
                </Select>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setShowCreateRest(false)}>
                    Cancel
                  </Button>
                  <Button type="submit">
                    <Plus className="h-4 w-4" />
                    Create Workspace
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

export default function SettingsPage() {
  return (
    <AppShell
      title="Settings & Team"
      subtitle="Configure restaurant targets, multi-restaurant workspaces, team roles, and integrations"
    >
      <SettingsContent />
    </AppShell>
  );
}
