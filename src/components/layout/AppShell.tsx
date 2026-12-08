"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { Bot, Building2, Database, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  RestaurantProvider,
  useOptionalRestaurant,
  useRestaurant,
} from "./RestaurantContext";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";

const SUB_TABS: Array<{
  matches: (p: string) => boolean;
  links: Array<{ label: string; href: string }>;
}> = [
  {
    matches: (p) =>
      p.startsWith("/dashboard") ||
      p.startsWith("/menu") ||
      p.startsWith("/forecasting") ||
      p.startsWith("/sustainability") ||
      p.startsWith("/ai-insights"),
    links: [
      { label: "Operations Overview", href: "/dashboard" },
      { label: "Menu & Recipes", href: "/menu" },
      { label: "Demand Forecasting", href: "/forecasting" },
      { label: "Sustainability", href: "/sustainability" },
      { label: "AI Insights", href: "/ai-insights" },
    ],
  },
  {
    matches: (p) =>
      p.startsWith("/inventory") ||
      p.startsWith("/ingredients") ||
      p.startsWith("/preparation-planner"),
    links: [
      { label: "Smart Inventory", href: "/inventory" },
      { label: "Ingredients Catalog", href: "/ingredients" },
      { label: "Preparation Planner", href: "/preparation-planner" },
    ],
  },
  {
    matches: (p) => p.startsWith("/reports") || p.startsWith("/waste"),
    links: [
      { label: "Reports & Exports", href: "/reports" },
      { label: "Waste Logging & Ledger", href: "/waste" },
    ],
  },
];

function CreateRestaurantOnboarding({
  onCreated,
  contextError,
}: {
  onCreated: () => Promise<void>;
  contextError?: string | null;
}) {
  const [name, setName] = React.useState("");
  const [cuisine, setCuisine] = React.useState("Modern Kitchen");
  const [currency, setCurrency] = React.useState("USD");
  const [submitting, setSubmitting] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErr(null);
    try {
      const res = await fetch("/api/v1/restaurants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, cuisine_type: cuisine, currency }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create restaurant");
      await onCreated();
      window.location.reload();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Error creating restaurant");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg py-10">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2ecc71]/15 text-[#2ecc71] border border-[#2ecc71]/25">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base">Set up your first restaurant</CardTitle>
              <CardDescription>
                Create an isolated restaurant workspace to start tracking waste, inventory, and AI insights.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Restaurant Name
              </label>
              <Input
                required
                placeholder="e.g. The Gourmet Hub"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Cuisine Type
                </label>
                <Input
                  value={cuisine}
                  onChange={(e) => setCuisine(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Currency
                </label>
                <Select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                >
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                  <option value="INR">INR (₹)</option>
                </Select>
              </div>
            </div>
            {(err || contextError) && (
              <p className="text-xs text-red-400">{err || contextError}</p>
            )}
            <Button type="submit" disabled={submitting} className="w-full">
              <Plus className="h-4 w-4" />
              {submitting ? "Creating workspace..." : "Create Restaurant Workspace"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function ShellInner({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname() || "/";
  const {
    restaurants,
    activeRestaurant,
    loading,
    error: contextError,
    refreshContext,
    openAiPanel,
  } = useRestaurant();

  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [seeding, setSeeding] = React.useState(false);
  const [seedMessage, setSeedMessage] = React.useState<string | null>(null);

  async function handleSeedSampleData() {
    if (!activeRestaurant) return;
    setSeeding(true);
    setSeedMessage(null);
    try {
      const res = await fetch("/api/v1/restaurants/seed-sample", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: activeRestaurant.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to load starter dataset");
      setSeedMessage(
        `Loaded ${data.menuItems} menu items, ${data.ingredients} ingredients, and ${data.mealRecords} historical meal records into PostgreSQL.`
      );
      window.location.reload();
    } catch (err) {
      setSeedMessage(err instanceof Error ? err.message : "Error seeding data");
    } finally {
      setSeeding(false);
    }
  }

  const activeSubGroup = SUB_TABS.find((g) => g.matches(pathname));

  return (
    <div
      className="flex min-h-screen text-slate-100"
      style={{
        background:
          "radial-gradient(circle at 18% 0%, rgba(46, 204, 113, 0.08), transparent 42%), radial-gradient(circle at 82% 10%, rgba(245, 158, 11, 0.07), transparent 42%), #090d0b",
      }}
    >
      <Sidebar mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />

      <div className="flex-1 min-w-0 flex flex-col">
        <div className="sticky top-0 z-30 border-b border-white/10 bg-[#090d0b]/80 backdrop-blur-xl px-4 sm:px-6 py-3.5 space-y-3">
          <TopBar
            showBackToKitchen
            onOpenMobileMenu={() => setMobileOpen(true)}
            actions={
              <button
                type="button"
                onClick={() => openAiPanel("chat")}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#2ecc71]/40 bg-[#0f2419]/85 px-3.5 text-xs font-semibold text-[#86efac] hover:bg-[#173626] hover:text-white cursor-pointer"
              >
                <Bot className="h-3.5 w-3.5 text-[#2ecc71]" />
                AI Station
              </button>
            }
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-lg font-bold tracking-tight text-white truncate">
                {title}
              </h1>
              {subtitle && (
                <p className="text-xs text-slate-400 truncate">{subtitle}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeRestaurant &&
                ["owner", "manager"].includes(activeRestaurant.memberRole) && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleSeedSampleData}
                    disabled={seeding}
                    title="Populate starter 28-day records into PostgreSQL for ML evaluation"
                  >
                    <Database className="h-3.5 w-3.5 text-[#2ecc71]" />
                    {seeding ? "Loading..." : "Load Starter Data"}
                  </Button>
                )}
              {actions}
            </div>
          </div>

          {activeSubGroup && (
            <nav aria-label="Module sub-navigation" className="flex flex-wrap gap-1.5 pt-0.5">
              {activeSubGroup.links.map((link) => {
                const isCurrent =
                  pathname === link.href || pathname.startsWith(link.href + "/");
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-medium transition-all border",
                      isCurrent
                        ? "border-[#2ecc71]/50 bg-[#2ecc71]/18 text-[#86efac]"
                        : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white hover:bg-white/[0.07]"
                    )}
                  >
                    {link.label}
                  </Link>
                );
              })}
            </nav>
          )}

          {seedMessage && (
            <div className="rounded-xl border border-[#2ecc71]/35 bg-[#2ecc71]/10 px-3 py-1.5 text-xs text-[#86efac]">
              {seedMessage}
            </div>
          )}
        </div>

        <main className="flex-1 p-4 sm:p-6">
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
            className="mx-auto max-w-7xl space-y-6"
          >
            {!loading && restaurants.length === 0 ? (
              <CreateRestaurantOnboarding
                onCreated={refreshContext}
                contextError={contextError}
              />
            ) : (
              children
            )}
          </motion.div>
        </main>
      </div>
    </div>
  );
}

export function AppShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const existing = useOptionalRestaurant();
  if (existing) {
    return (
      <ShellInner title={title} subtitle={subtitle} actions={actions}>
        {children}
      </ShellInner>
    );
  }
  return (
    <RestaurantProvider>
      <ShellInner title={title} subtitle={subtitle} actions={actions}>
        {children}
      </ShellInner>
    </RestaurantProvider>
  );
}
