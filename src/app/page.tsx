"use client";

import * as React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Bot,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Leaf,
  ShieldCheck,
  TrendingUp,
  Boxes,
  Sparkles,
} from "lucide-react";
import { BrandLogo } from "@/components/ui/brand-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const MODULES = [
  {
    icon: Camera,
    title: "AI Food Waste Vision",
    desc: "YOLO + OpenCV plate segmentation paired with Gemini visual categorization and mandatory kitchen staff verification.",
  },
  {
    icon: TrendingUp,
    title: "XGBoost Demand Forecasting",
    desc: "7, 14, and 30-day per-dish meal predictions with confidence bounds and honest insufficient-data flags.",
  },
  {
    icon: Boxes,
    title: "Smart Inventory Prediction",
    desc: "Forecast-driven usage math, days-remaining tracking, expiry alerts, and safety-stock replenishment.",
  },
  {
    icon: ClipboardCheck,
    title: "Preparation Planner",
    desc: "SciPy linear optimization aligns tomorrow's batch prep with predicted demand and real-time stock.",
  },
  {
    icon: ShieldCheck,
    title: "AI Decision Center",
    desc: "Every AI recommendation requires explicit manager approval, backed by a full PostgreSQL audit trail.",
  },
  {
    icon: Bot,
    title: "Grounded AI Assistant",
    desc: "Ask natural-language questions powered by Gemini function calling against your restaurant's live data.",
  },
];

export default function LandingPage() {
  const [dailyMeals, setDailyMeals] = React.useState(220);
  const [avgWastePct, setAvgWastePct] = React.useState(12);
  const [costPerMeal, setCostPerMeal] = React.useState(5.5);

  const monthlyMeals = dailyMeals * 30;
  const currentMonthlyWasteCost = monthlyMeals * (avgWastePct / 100) * costPerMeal;
  const scenarioSavings25Pct = currentMonthlyWasteCost * 0.25;

  return (
    <div className="min-h-screen bg-[#f6f8f7] text-slate-900">
      {/* Top Navigation */}
      <header className="sticky top-0 z-40 border-b border-[#e2e8e4] bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 sm:px-6 py-3.5">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandLogo className="h-8 w-8" />
            <div>
              <span className="text-base font-bold tracking-tight text-[#0f3d2e]">
                TrayTrack
              </span>
              <span className="ml-2 hidden sm:inline-block text-xs text-slate-500">
                Smarter Meals. Less Waste.
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#modules" className="hover:text-[#0f3d2e]">
              Platform
            </a>
            <a href="#workflow" className="hover:text-[#0f3d2e]">
              How it works
            </a>
            <a href="#calculator" className="hover:text-[#0f3d2e]">
              Impact Estimator
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link href="/login">
              <Button variant="ghost" size="sm">
                Sign in
              </Button>
            </Link>
            <Link href="/register">
              <Button size="sm">
                Start Workspace
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 pt-14 pb-16">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="lg:col-span-7 space-y-6"
          >
            <Badge className="px-3 py-1 text-xs">
              <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
              AI-Powered Restaurant Intelligence
            </Badge>

            <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-[#0f3d2e] leading-[1.1]">
              Know what was wasted, why it happened, and what to prep tomorrow.
            </h1>

            <p className="max-w-2xl text-base sm:text-lg text-slate-600 leading-relaxed">
              TrayTrack unifies kitchen waste logging, YOLO + OpenCV plate vision, XGBoost demand forecasting, smart inventory prediction, and Google Gemini decision support inside a multi-tenant PostgreSQL platform.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link href="/register">
                <Button size="lg">
                  Launch Restaurant Workspace
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link href="/dashboard">
                <Button variant="outline" size="lg">
                  Open Operations Console
                </Button>
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-[#e2e8e4]">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                PostgreSQL RLS tenant isolation
              </div>
              <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                Human-verified vision & decisions
              </div>
              <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                Zero invented metrics
              </div>
            </div>
          </motion.div>

          {/* Editorial Product Preview Card */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.1 }}
            className="lg:col-span-5"
          >
            <Card className="overflow-hidden border-[#d4e0d9] shadow-md">
              <div className="bg-[#0f3d2e] px-5 py-4 text-white flex items-center justify-between">
                <div>
                  <div className="text-xs uppercase tracking-wider text-emerald-300 font-semibold">
                    AI Decision Center
                  </div>
                  <div className="text-sm font-semibold mt-0.5">
                    Approval-Gated Kitchen Intelligence
                  </div>
                </div>
                <ShieldCheck className="h-5 w-5 text-emerald-300" />
              </div>
              <CardContent className="p-5 space-y-4 bg-white">
                <div className="rounded-lg border border-[#e2e8e4] bg-[#f8faf9] p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#0f3d2e]">
                      Preparation Optimization
                    </span>
                    <Badge variant="warning">Pending Approval</Badge>
                  </div>
                  <p className="text-xs text-slate-600">
                    Align next-day batch prep with XGBoost demand forecasts and current cold-storage stock before service begins.
                  </p>
                </div>

                <div className="rounded-lg border border-[#e2e8e4] bg-[#f8faf9] p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#0f3d2e]">
                      Inventory Risk & Replenishment
                    </span>
                    <Badge variant="success">Formula-Verified</Badge>
                  </div>
                  <p className="text-xs text-slate-600">
                    Replenishment = max(0, Expected Usage + Safety Stock − Available − Incoming). Every unit traced in PostgreSQL.
                  </p>
                </div>

                <div className="rounded-lg border border-[#e2e8e4] bg-[#f8faf9] p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#0f3d2e]">
                      Isolation Forest Anomaly Scan
                    </span>
                    <Badge>Automated</Badge>
                  </div>
                  <p className="text-xs text-slate-600">
                    Surfaces unexpected waste spikes and prep-vs-served gaps objectively without assigning personal blame.
                  </p>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        </div>
      </section>

      {/* Modules Grid */}
      <section id="modules" className="bg-white border-y border-[#e2e8e4] py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="max-w-2xl space-y-2 mb-10">
            <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Complete Operational Suite
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0f3d2e]">
              14 integrated modules built for real kitchens
            </h2>
            <p className="text-sm text-slate-600">
              Every chart, forecast, and recommendation reads from your restaurant&apos;s authorized Supabase PostgreSQL records.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {MODULES.map((mod) => {
              const Icon = mod.icon;
              return (
                <Card key={mod.title} className="hover:border-emerald-300 transition-colors">
                  <CardContent className="p-5 space-y-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-[#0f3d2e]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="text-base font-semibold text-slate-900">
                      {mod.title}
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      {mod.desc}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* Workflow & Impact Estimator */}
      <section id="workflow" className="mx-auto max-w-7xl px-4 sm:px-6 py-16">
        <div className="grid gap-10 lg:grid-cols-2 lg:items-start">
          <div className="space-y-5">
            <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Daily Kitchen Loop
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0f3d2e]">
              From plate scan to tomorrow&apos;s prep checklist
            </h2>
            <ol className="space-y-4">
              {[
                {
                  step: "01",
                  title: "Capture & Verify Waste",
                  text: "Log waste manually or upload plate photos for YOLO/OpenCV segmentation and staff weight confirmation.",
                },
                {
                  step: "02",
                  title: "Forecast Demand & Stock",
                  text: "XGBoost predicts 7–30 day dish demand while deterministic formulas compute exact ingredient replenishment.",
                },
                {
                  step: "03",
                  title: "Optimize & Approve Prep",
                  text: "Review tomorrow's SciPy-optimized prep plan, approve AI Decision Center actions, and export PDF/CSV reports.",
                },
              ].map((item) => (
                <li
                  key={item.step}
                  className="flex gap-4 rounded-xl border border-[#e2e8e4] bg-white p-4"
                >
                  <span className="text-sm font-bold text-emerald-700 tabular-nums">
                    {item.step}
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      {item.text}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <Card id="calculator" className="border-[#d4e0d9]">
            <CardContent className="p-6 space-y-5">
              <div className="flex items-center gap-2">
                <Leaf className="h-5 w-5 text-emerald-600" />
                <div>
                  <h3 className="text-base font-semibold text-[#0f3d2e]">
                    Interactive Waste Scenario Estimator
                  </h3>
                  <p className="text-xs text-slate-500">
                    Hypothetical scenario calculator based on your inputs (not guaranteed savings).
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <div className="flex justify-between text-xs font-medium text-slate-700 mb-1">
                    <span>Daily meals served</span>
                    <span className="tabular-nums font-semibold">{dailyMeals}</span>
                  </div>
                  <input
                    type="range"
                    min={30}
                    max={1000}
                    step={10}
                    value={dailyMeals}
                    onChange={(e) => setDailyMeals(Number(e.target.value))}
                    className="w-full accent-[#0f3d2e]"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-medium text-slate-700 mb-1">
                    <span>Estimated current waste rate (%)</span>
                    <span className="tabular-nums font-semibold">{avgWastePct}%</span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={30}
                    step={1}
                    value={avgWastePct}
                    onChange={(e) => setAvgWastePct(Number(e.target.value))}
                    className="w-full accent-[#0f3d2e]"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-medium text-slate-700 mb-1">
                    <span>Average ingredient cost per meal ($)</span>
                    <span className="tabular-nums font-semibold">${costPerMeal.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={1.5}
                    max={25}
                    step={0.5}
                    value={costPerMeal}
                    onChange={(e) => setCostPerMeal(Number(e.target.value))}
                    className="w-full accent-[#0f3d2e]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#f1f5f3] p-4">
                <div>
                  <div className="text-[11px] text-slate-500">Est. Monthly Waste Loss</div>
                  <div className="text-xl font-bold text-slate-900 tabular-nums">
                    ${currentMonthlyWasteCost.toLocaleString("en-US", { maximumFractionDigits: 0 })}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">25% Reduction Scenario</div>
                  <div className="text-xl font-bold text-emerald-700 tabular-nums">
                    ${scenarioSavings25Pct.toLocaleString("en-US", { maximumFractionDigits: 0 })}/mo
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      <footer className="border-t border-[#e2e8e4] bg-white py-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <BrandLogo className="h-5 w-5" />
            <span className="font-semibold text-[#0f3d2e]">TrayTrack</span>
            <span>— Smarter Meals. Less Waste.</span>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/login" className="hover:text-[#0f3d2e]">
              Sign in
            </Link>
            <Link href="/register" className="hover:text-[#0f3d2e]">
              Create Account
            </Link>
            <Link href="/help" className="hover:text-[#0f3d2e]">
              Documentation
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
