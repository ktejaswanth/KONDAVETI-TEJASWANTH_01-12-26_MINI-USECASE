"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  LayoutDashboard,
  Trash2,
  Camera,
  UtensilsCrossed,
  Carrot,
  Boxes,
  TrendingUp,
  ClipboardCheck,
  Sparkles,
  ShieldCheck,
  Bot,
  FileBarChart2,
  Leaf,
  Settings,
  Bell,
  HelpCircle,
  User,
  LogOut,
  Menu,
  X,
  Plus,
  Building2,
  Database,
} from "lucide-react";
import { BrandLogo } from "@/components/ui/brand-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { createClient, isSupabaseBrowserConfigured } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { RestaurantProvider, useRestaurant } from "./RestaurantContext";

const NAV_ITEMS = [
  { label: "Overview", href: "/dashboard", icon: LayoutDashboard },
  { label: "Waste Management", href: "/waste", icon: Trash2 },
  { label: "AI Vision", href: "/ai-vision", icon: Camera },
  { label: "Menu Management", href: "/menu", icon: UtensilsCrossed },
  { label: "Ingredients", href: "/ingredients", icon: Carrot },
  { label: "Inventory", href: "/inventory", icon: Boxes },
  { label: "Demand Forecasting", href: "/forecasting", icon: TrendingUp },
  { label: "Preparation Planner", href: "/preparation-planner", icon: ClipboardCheck },
  { label: "AI Insights", href: "/ai-insights", icon: Sparkles },
  { label: "AI Decision Center", href: "/ai-decision-center", icon: ShieldCheck },
  { label: "AI Assistant", href: "/ai-assistant", icon: Bot },
  { label: "Reports", href: "/reports", icon: FileBarChart2 },
  { label: "Sustainability", href: "/sustainability", icon: Leaf },
  { label: "Settings", href: "/settings", icon: Settings },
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
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-[#0f3d2e]">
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
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Restaurant Name
              </label>
              <Input
                required
                placeholder="e.g. Canopy Bistro Downtown"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Cuisine Type
                </label>
                <Input
                  value={cuisine}
                  onChange={(e) => setCuisine(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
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
              <p className="text-xs text-red-600">{err || contextError}</p>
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
  const pathname = usePathname();
  const router = useRouter();
  const {
    restaurants,
    activeRestaurant,
    setActiveRestaurantId,
    loading,
    error: contextError,
    unreadNotifications,
    refreshContext,
  } = useRestaurant();

  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [seeding, setSeeding] = React.useState(false);
  const [seedMessage, setSeedMessage] = React.useState<string | null>(null);

  async function handleSignOut() {
    if (isSupabaseBrowserConfigured()) {
      const supabase = createClient();
      await supabase.auth.signOut();
    }
    router.push("/login");
  }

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

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-[#e2e8e4]">
      <div className="flex items-center gap-2.5 px-4 py-4 border-b border-[#eef2ef]">
        <BrandLogo className="h-8 w-8 shrink-0" />
        <div className="min-w-0">
          <div className="text-sm font-bold tracking-tight text-[#0f3d2e]">
            TrayTrack
          </div>
          <div className="text-[11px] text-slate-500 truncate">
            Smarter Meals. Less Waste.
          </div>
        </div>
      </div>

      {restaurants.length > 0 && (
        <div className="px-3 py-3 border-b border-[#eef2ef]">
          <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Active Restaurant
          </label>
          <Select
            value={activeRestaurant?.id || ""}
            onChange={(e) => setActiveRestaurantId(e.target.value)}
            className="h-8 text-xs font-medium"
          >
            {restaurants.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
          {activeRestaurant && (
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
              <span className="capitalize">Role: {activeRestaurant.memberRole.replace("_", " ")}</span>
              <span>{activeRestaurant.currency}</span>
            </div>
          )}
        </div>
      )}

      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active =
            pathname === item.href ||
            (item.href !== "/dashboard" && pathname.startsWith(item.href + "/"));
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors",
                active
                  ? "bg-[#0f3d2e] text-white"
                  : "text-slate-600 hover:bg-[#f1f5f3] hover:text-[#0f3d2e]"
              )}
            >
              <Icon
                className={cn(
                  "h-4 w-4 shrink-0",
                  active ? "text-emerald-300" : "text-slate-400"
                )}
              />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-[#eef2ef] p-2.5 space-y-1">
        <Link
          href="/notifications"
          onClick={() => setMobileOpen(false)}
          className="flex items-center justify-between rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-[#f1f5f3]"
        >
          <span className="flex items-center gap-2">
            <Bell className="h-3.5 w-3.5 text-slate-400" />
            Notifications
          </span>
          {unreadNotifications > 0 && (
            <Badge variant="danger" className="px-1.5 py-0 text-[10px]">
              {unreadNotifications}
            </Badge>
          )}
        </Link>
        <Link
          href="/profile"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-[#f1f5f3]"
        >
          <User className="h-3.5 w-3.5 text-slate-400" />
          Profile
        </Link>
        <Link
          href="/help"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-[#f1f5f3]"
        >
          <HelpCircle className="h-3.5 w-3.5 text-slate-400" />
          Help & Docs
        </Link>
        <button
          type="button"
          onClick={handleSignOut}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#f6f8f7]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-[80vw] h-full">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-2 top-3 rounded-md p-1 text-slate-500 hover:bg-slate-100"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 border-b border-[#e2e8e4] bg-white/95 backdrop-blur-xs px-4 sm:px-6 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden rounded-lg border border-[#e2e8e4] p-2 text-slate-700 hover:bg-slate-50"
                aria-label="Open menu"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <h1 className="text-lg font-semibold tracking-tight text-slate-900 truncate">
                  {title}
                </h1>
                {subtitle && (
                  <p className="text-xs text-slate-500 truncate">{subtitle}</p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {activeRestaurant &&
                ["owner", "manager"].includes(activeRestaurant.memberRole) && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleSeedSampleData}
                    disabled={seeding}
                    title="Populate starter 28-day records into PostgreSQL for ML evaluation"
                  >
                    <Database className="h-3.5 w-3.5 text-emerald-600" />
                    {seeding ? "Loading..." : "Load Starter Data"}
                  </Button>
                )}
              {actions}
            </div>
          </div>
          {seedMessage && (
            <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-[#0f3d2e]">
              {seedMessage}
            </div>
          )}
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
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
  return (
    <RestaurantProvider>
      <ShellInner title={title} subtitle={subtitle} actions={actions}>
        {children}
      </ShellInner>
    </RestaurantProvider>
  );
}
