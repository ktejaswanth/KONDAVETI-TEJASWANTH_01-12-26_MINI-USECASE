"use client";

import * as React from "react";
import { Save, User } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { LoadingState } from "@/components/ui/state-views";

function ProfileContent() {
  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [msg, setMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    fetch("/api/v1/profile", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (json.profile) {
          setFullName(json.profile.full_name || "");
          setEmail(json.profile.email || "");
          setPhone(json.profile.phone || "");
        }
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    const res = await fetch("/api/v1/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ full_name: fullName, phone: phone || null }),
    });
    setSaving(false);
    setMsg(res.ok ? "Profile updated successfully." : "Unable to update profile.");
  }

  if (loading) return <LoadingState />;

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <User className="h-4 w-4 text-emerald-600" />
          Personal Profile
        </CardTitle>
        <CardDescription>Manage your TrayTrack operator identity</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Email</label>
            <Input value={email} disabled />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Full Name</label>
            <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Phone</label>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          {msg && <p className="text-xs text-emerald-700">{msg}</p>}
          <Button type="submit" disabled={saving}>
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : "Save Profile"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export default function ProfilePage() {
  return (
    <AppShell title="User Profile" subtitle="Manage your personal account details">
      <ProfileContent />
    </AppShell>
  );
}
