"use client";

import * as React from "react";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Download, FileBarChart2, FileSpreadsheet, Loader2, Sparkles } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { useRestaurant } from "@/components/layout/RestaurantContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-views";
import { formatDateTime } from "@/lib/utils";

interface ReportRecord {
  id: string;
  report_type: string;
  title: string;
  period_start: string;
  period_end: string;
  metrics: Record<string, unknown>;
  ai_summary: string | null;
  recommendations: Array<{ title: string; action: string; priority: string }>;
  created_at: string;
}

function ReportsContent() {
  const { activeRestaurant } = useRestaurant();
  const [reports, setReports] = React.useState<ReportRecord[]>([]);
  const [activeReport, setActiveReport] = React.useState<ReportRecord | null>(null);
  const [reportType, setReportType] = React.useState("weekly_waste");
  const [periodStart, setPeriodStart] = React.useState(() =>
    new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10)
  );
  const [periodEnd, setPeriodEnd] = React.useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [loading, setLoading] = React.useState(true);
  const [generating, setGenerating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const loadReports = React.useCallback(async () => {
    if (!activeRestaurant) return;
    try {
      const res = await fetch(`/api/v1/reports?restaurantId=${activeRestaurant.id}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load reports");
      setReports(json.reports || []);
      setActiveReport((prev) => prev || json.reports?.[0] || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error loading reports");
    } finally {
      setLoading(false);
    }
  }, [activeRestaurant]);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!cancelled) await loadReports();
    })();
    return () => {
      cancelled = true;
    };
  }, [loadReports]);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRestaurant) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/reports/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurantId: activeRestaurant.id,
          reportType,
          periodStart,
          periodEnd,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Report generation failed");
      setActiveReport(json.report);
      await loadReports();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Report generation failed");
    } finally {
      setGenerating(false);
    }
  }

  function exportCsv(rep: ReportRecord) {
    const rows = [
      ["Title", rep.title],
      ["Type", rep.report_type],
      ["Period", `${rep.period_start} to ${rep.period_end}`],
      ["Generated At", rep.created_at],
      [],
      ["Metric", "Value"],
      ...Object.entries(rep.metrics || {}).map(([k, v]) => [
        k,
        typeof v === "object" ? JSON.stringify(v) : String(v),
      ]),
    ];
    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `traytrack-${rep.report_type}-${rep.period_end}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportPdf(rep: ReportRecord) {
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.setTextColor(15, 61, 46);
    doc.text("TrayTrack Performance Report", 14, 18);

    doc.setFontSize(11);
    doc.setTextColor(51, 65, 85);
    doc.text(rep.title, 14, 26);
    doc.setFontSize(9);
    doc.text(`Generated: ${formatDateTime(rep.created_at)}`, 14, 32);

    const metricRows = Object.entries(rep.metrics || {}).map(([k, v]) => [
      k,
      typeof v === "object" ? JSON.stringify(v) : String(v),
    ]);

    autoTable(doc, {
      startY: 38,
      head: [["Metric", "Measured / Computed Value"]],
      body: metricRows,
      headStyles: { fillColor: [15, 61, 46] },
    });

    const finalY =
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 120;
    doc.setFontSize(11);
    doc.setTextColor(15, 61, 46);
    doc.text("AI Management Summary", 14, finalY + 12);

    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    const wrapped = doc.splitTextToSize(rep.ai_summary || "N/A", 180);
    doc.text(wrapped, 14, finalY + 19);

    doc.save(`traytrack-${rep.report_type}-${rep.period_end}.pdf`);
  }

  const categoryChartData = activeReport?.metrics?.wasteByCategoryKg
    ? Object.entries(
        activeReport.metrics.wasteByCategoryKg as Record<string, number>
      ).map(([category, kg]) => ({
        category: category.replace(/_/g, " "),
        wasteKg: Number(kg),
      }))
    : [];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Generate Performance Report</CardTitle>
          <CardDescription>
            All numeric metrics originate from PostgreSQL; Gemini synthesizes the management summary
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleGenerate} className="grid gap-3 sm:grid-cols-4 items-end">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Report Type</label>
              <Select value={reportType} onChange={(e) => setReportType(e.target.value)}>
                <option value="daily_waste">Daily Waste Report</option>
                <option value="weekly_waste">Weekly Waste Report</option>
                <option value="monthly_waste">Monthly Waste Report</option>
                <option value="ingredient_usage">Ingredient Usage Report</option>
                <option value="inventory">Inventory Report</option>
                <option value="menu_performance">Menu Performance Report</option>
                <option value="financial_loss">Financial Loss Report</option>
                <option value="sustainability">Sustainability Report</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Period Start</label>
              <Input
                type="date"
                value={periodStart}
                onChange={(e) => setPeriodStart(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Period End</label>
              <Input
                type="date"
                value={periodEnd}
                onChange={(e) => setPeriodEnd(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={generating}>
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Generate Report
                </>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      {error && <ErrorState message={error} onRetry={loadReports} />}

      {loading ? (
        <LoadingState />
      ) : reports.length === 0 ? (
        <EmptyState
          icon={FileBarChart2}
          title="No reports generated yet"
          description="Choose a report type and date range above to generate your first exportable report."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-4 h-fit">
            <CardHeader>
              <CardTitle>Report Archive</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {reports.map((rep) => (
                <button
                  key={rep.id}
                  type="button"
                  onClick={() => setActiveReport(rep)}
                  className={`w-full text-left rounded-xl border p-3 transition-colors cursor-pointer ${
                    activeReport?.id === rep.id
                      ? "border-[#2ecc71]/55 bg-[#2ecc71]/12"
                      : "border-white/10 bg-white/[0.03] hover:bg-white/[0.07]"
                  }`}
                >
                  <div className="text-xs font-semibold text-white">{rep.title}</div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    {formatDateTime(rep.created_at)}
                  </div>
                </button>
              ))}
            </CardContent>
          </Card>

          {activeReport && (
            <Card className="lg:col-span-8">
              <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base">{activeReport.title}</CardTitle>
                  <CardDescription>
                    Generated {formatDateTime(activeReport.created_at)}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => exportCsv(activeReport)}>
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    Export CSV
                  </Button>
                  <Button size="sm" onClick={() => exportPdf(activeReport)}>
                    <Download className="h-3.5 w-3.5" />
                    Export PDF
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl bg-white/[0.04] p-3 border border-white/10">
                    <div className="text-[11px] text-slate-400">Total Waste</div>
                    <div className="text-lg font-bold text-white tabular-nums">
                      {String(activeReport.metrics.totalWasteKg ?? 0)} kg
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.04] p-3 border border-white/10">
                    <div className="text-[11px] text-slate-400">Waste Cost</div>
                    <div className="text-lg font-bold text-red-400 tabular-nums">
                      {String(activeReport.metrics.totalWasteCost ?? 0)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.04] p-3 border border-white/10">
                    <div className="text-[11px] text-slate-400">Meals Sold</div>
                    <div className="text-lg font-bold text-white tabular-nums">
                      {String(activeReport.metrics.totalMealsSold ?? 0)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.04] p-3 border border-white/10">
                    <div className="text-[11px] text-slate-400">Revenue</div>
                    <div className="text-lg font-bold text-[#2ecc71] tabular-nums">
                      {String(activeReport.metrics.totalRevenue ?? 0)}
                    </div>
                  </div>
                </div>

                {categoryChartData.length > 0 && (
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                    <div className="mb-2 text-xs font-semibold text-[#86efac]">
                      Waste Breakdown by Category (kg)
                    </div>
                    <div className="h-52">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={categoryChartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" vertical={false} />
                          <XAxis dataKey="category" tick={{ fontSize: 11, fill: "#94a3b8" }} />
                          <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} />
                          <Tooltip contentStyle={{ backgroundColor: "#0c1410", borderColor: "rgba(46,204,113,0.35)", color: "#f8fafc" }} />
                          <Bar dataKey="wasteKg" name="Waste (kg)" fill="#2ecc71" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-2">
                  <div className="text-xs font-semibold text-[#86efac]">
                    AI Executive Narrative
                  </div>
                  <p className="text-xs leading-relaxed text-slate-300 whitespace-pre-line">
                    {activeReport.ai_summary}
                  </p>
                </div>

                {activeReport.recommendations?.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-white">
                      Recommended Next Actions
                    </div>
                    {activeReport.recommendations.map((rec, i) => (
                      <div
                        key={i}
                        className="flex items-start justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-white">{rec.title}</div>
                          <p className="text-slate-300 mt-0.5">{rec.action}</p>
                        </div>
                        <Badge variant="outline">{rec.priority}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

export default function ReportsPage() {
  return (
    <AppShell
      title="AI Report Generator"
      subtitle="Verified operational reports with charts, Gemini summaries, and PDF / CSV export"
    >
      <ReportsContent />
    </AppShell>
  );
}
