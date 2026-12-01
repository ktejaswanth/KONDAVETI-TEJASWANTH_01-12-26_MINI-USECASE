"use client";

import * as React from "react";
import { BookOpen, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function HelpPage() {
  return (
    <AppShell
      title="Help & Documentation"
      subtitle="Architecture, AI guardrails, and daily kitchen workflows"
    >
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-emerald-600" />
              Daily Kitchen Workflow
            </CardTitle>
            <CardDescription>How TrayTrack connects operations to AI intelligence</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs text-slate-600 leading-relaxed">
            <p>
              <strong>1. Menu & Ingredients:</strong> Define ingredients with unit costs and safety stock, then link them to menu items to unlock recipe-level cost per serving.
            </p>
            <p>
              <strong>2. Waste Capture & AI Vision:</strong> Log prep trim, spoilage, or leftovers manually on <em>Waste Management</em>, or upload tray photos on <em>AI Vision</em> for YOLO/OpenCV detection and staff verification.
            </p>
            <p>
              <strong>3. Forecasting & Prep Planning:</strong> Train XGBoost on 14+ days of meal service counts to predict 7–30 day demand, then generate an optimized preparation checklist on <em>Preparation Planner</em>.
            </p>
            <p>
              <strong>4. Decision Governance:</strong> Review all synthesized actions inside the <em>AI Decision Center</em> before approving.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Security & AI Honesty Principles
            </CardTitle>
            <CardDescription>Built for multi-tenant production safety</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs text-slate-600 leading-relaxed">
            <p>
              <strong>Tenant Isolation:</strong> Every database table enforces Supabase PostgreSQL Row-Level Security (RLS) scoped by <code>restaurant_members</code>.
            </p>
            <p>
              <strong>No Invented Numbers:</strong> Gemini runs strictly server-side using controlled function calling and Zod validation. It cannot execute raw SQL or fabricate stock levels.
            </p>
            <p>
              <strong>Human-in-the-Loop:</strong> Plate vision weights remain <code>null</code> unless a calibrated tray scale reference is supplied, and staff must verify before saving.
            </p>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
