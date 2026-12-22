"use client";

import React, { useState } from "react";
import { Download, FileBarChart2, GitCompare, Plus } from "lucide-react";
import { TrendLineChart, type ChartPoint } from "@/components/charts/interactive-charts";
import {
  Button,
  Dialog,
  EmptyState,
  Input,
  Panel,
  Select,
  StatusBadge,
} from "@/components/ui/primitives";
import { formatUtcDate, formatUtcDateTime, formatUtcTime } from "@/lib/format-date";
import type { ReportRecord } from "@/lib/db/types";
import type { CompiledReportPayload } from "@/lib/reports/compiler";

function deltaText(a: number | null, b: number | null, suffix = ""): string {
  if (a === null || b === null) return "—";
  const d = Math.round((b - a) * 10) / 10;
  return `${d >= 0 ? "+" : ""}${d}${suffix}`;
}

export function ReportsClient({ initialReports }: { initialReports: ReportRecord[] }) {
  const [reports, setReports] = useState<ReportRecord[]>(initialReports);
  const [selectedId, setSelectedId] = useState<string>(initialReports[0]?.id ?? "");
  const [compareMode, setCompareMode] = useState(false);
  const [baseReportId, setBaseReportId] = useState<string>(initialReports[1]?.id ?? "");
  const [targetReportId, setTargetReportId] = useState<string>(initialReports[0]?.id ?? "");

  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState("Monthly Website & Competitor Intelligence Report");
  const [reportType, setReportType] = useState<"executive" | "health" | "competitor" | "regression">(
    "executive"
  );
  const [periodDays, setPeriodDays] = useState(30);
  const [generating, setGenerating] = useState(false);

  const reloadReports = async (selectId?: string) => {
    const res = await fetch("/api/reports");
    const json = (await res.json()) as { reports?: ReportRecord[] };
    const list = json.reports ?? [];
    setReports(list);
    if (selectId) setSelectedId(selectId);
    if (list.length >= 2) {
      setTargetReportId(list[0]!.id);
      setBaseReportId(list[1]!.id);
    }
  };

  const generateReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, reportType, periodDays: Number(periodDays) }),
      });
      const json = (await res.json()) as { report?: ReportRecord };
      if (res.ok && json.report) {
        setModalOpen(false);
        setCompareMode(false);
        await reloadReports(json.report.id);
      }
    } finally {
      setGenerating(false);
    }
  };

  const selected = reports.find((r) => r.id === selectedId) ?? null;
  const payload = selected
    ? (selected.payload_json as unknown as CompiledReportPayload)
    : null;

  const baseRep = reports.find((r) => r.id === baseReportId) ?? null;
  const targetRep = reports.find((r) => r.id === targetReportId) ?? null;
  const basePayload = baseRep ? (baseRep.payload_json as unknown as CompiledReportPayload) : null;
  const targetPayload = targetRep
    ? (targetRep.payload_json as unknown as CompiledReportPayload)
    : null;

  const runPoints: ChartPoint[] = payload
    ? [...(payload.runHistory ?? [])]
        .reverse()
        .filter((r) => r.healthScore !== null)
        .map((r) => ({
          label: formatUtcTime(r.createdAt),
          value: r.healthScore ?? 0,
        }))
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Reports</h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Generate evidence-backed executive reports, compare periods, and export PDF or CSV documents.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {reports.length >= 2 && (
            <Button
              variant={compareMode ? "primary" : "secondary"}
              onClick={() => setCompareMode((v) => !v)}
            >
              <GitCompare className="h-4 w-4" />
              {compareMode ? "Single Report View" : "Compare Reports"}
            </Button>
          )}
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Generate Report
          </Button>
        </div>
      </div>

      {reports.length === 0 ? (
        <EmptyState
          icon={<FileBarChart2 className="h-5 w-5" />}
          title="No reports generated yet"
          description="Compile test runs, findings, performance metrics, monitoring availability, and competitor updates into an exportable report."
          action={
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="h-4 w-4" />
              Generate First Report
            </Button>
          }
        />
      ) : compareMode && reports.length >= 2 ? (
        <Panel className="space-y-5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
            <h2 className="text-sm font-semibold">Report Period Comparison</h2>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={baseReportId}
                onChange={(e) => setBaseReportId(e.target.value)}
                className="w-64"
              >
                {reports.map((r) => (
                  <option key={r.id} value={r.id}>
                    Base: {r.title} ({formatUtcDate(r.created_at)})
                  </option>
                ))}
              </Select>
              <Select
                value={targetReportId}
                onChange={(e) => setTargetReportId(e.target.value)}
                className="w-64"
              >
                {reports.map((r) => (
                  <option key={r.id} value={r.id}>
                    Target: {r.title} ({formatUtcDate(r.created_at)})
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {basePayload && targetPayload && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-[11px] text-[var(--text-muted)]">
                  <tr>
                    <th className="px-4 py-2.5">Metric</th>
                    <th className="px-4 py-2.5">Baseline ({baseRep?.title})</th>
                    <th className="px-4 py-2.5">Target ({targetRep?.title})</th>
                    <th className="px-4 py-2.5">Delta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)] font-mono">
                  {[
                    [
                      "Average Health Score",
                      basePayload.overview.avgHealthScore,
                      targetPayload.overview.avgHealthScore,
                      "/100",
                    ],
                    [
                      "Pass Rate",
                      basePayload.overview.passRatePct,
                      targetPayload.overview.passRatePct,
                      "%",
                    ],
                    [
                      "Total Findings",
                      basePayload.overview.totalFindings,
                      targetPayload.overview.totalFindings,
                      "",
                    ],
                    [
                      "Critical + High Findings",
                      basePayload.overview.criticalFindings + basePayload.overview.highFindings,
                      targetPayload.overview.criticalFindings + targetPayload.overview.highFindings,
                      "",
                    ],
                    [
                      "Monitoring Uptime",
                      basePayload.overview.uptimePct,
                      targetPayload.overview.uptimePct,
                      "%",
                    ],
                    [
                      "Avg Page Load",
                      basePayload.performanceSummary.avgLoadEventMs,
                      targetPayload.performanceSummary.avgLoadEventMs,
                      "ms",
                    ],
                    [
                      "Competitor Changes",
                      basePayload.overview.competitorChangesCount,
                      targetPayload.overview.competitorChangesCount,
                      "",
                    ],
                  ].map(([label, a, b, unit]) => (
                    <tr key={String(label)}>
                      <td className="px-4 py-2.5 font-sans font-medium">{label}</td>
                      <td className="px-4 py-2.5 text-[var(--text-muted)]">
                        {a !== null ? `${a}${unit}` : "—"}
                      </td>
                      <td className="px-4 py-2.5 font-semibold">
                        {b !== null ? `${b}${unit}` : "—"}
                      </td>
                      <td className="px-4 py-2.5">
                        {deltaText(a as number | null, b as number | null, String(unit))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <Panel className="divide-y divide-[var(--border)] lg:col-span-4">
            <div className="px-4 py-3 text-xs font-semibold">Saved Reports ({reports.length})</div>
            {reports.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedId(r.id)}
                className={`w-full px-4 py-3 text-left hover:bg-[var(--bg-subtle)] ${
                  selectedId === r.id ? "bg-[var(--accent-soft)]" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold">{r.title}</span>
                  <StatusBadge status={r.report_type} />
                </div>
                <div className="mt-1 font-mono text-[11px] text-[var(--text-subtle)]">
                  {formatUtcDateTime(r.created_at)}
                </div>
              </button>
            ))}
          </Panel>

          <div className="space-y-4 lg:col-span-8">
            {selected && payload && (
              <Panel className="space-y-5 p-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
                  <div>
                    <StatusBadge status={selected.report_type} />
                    <h2 className="mt-2 text-lg font-semibold">{selected.title}</h2>
                    <div className="mt-1 font-mono text-[11px] text-[var(--text-subtle)]">
                      Generated {formatUtcDateTime(selected.created_at)} · AI Engine:{" "}
                      {payload.aiProvider}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <a
                      href={`/api/reports/${selected.id}/export?format=pdf`}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-3 text-xs font-medium hover:bg-[var(--border)]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export PDF
                    </a>
                    <a
                      href={`/api/reports/${selected.id}/export?format=csv`}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-3 text-xs font-medium hover:bg-[var(--border)]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export CSV
                    </a>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-subtle)]">
                    Executive Summary
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--text)]">
                    {selected.ai_executive_summary}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-md border border-[var(--border)] p-3">
                    <div className="text-[11px] text-[var(--text-muted)]">Avg Health</div>
                    <div className="mt-1 font-mono text-lg font-semibold">
                      {payload.overview.avgHealthScore ?? "—"}
                    </div>
                  </div>
                  <div className="rounded-md border border-[var(--border)] p-3">
                    <div className="text-[11px] text-[var(--text-muted)]">Pass Rate</div>
                    <div className="mt-1 font-mono text-lg font-semibold">
                      {payload.overview.passRatePct !== null
                        ? `${payload.overview.passRatePct}%`
                        : "—"}
                    </div>
                  </div>
                  <div className="rounded-md border border-[var(--border)] p-3">
                    <div className="text-[11px] text-[var(--text-muted)]">Findings</div>
                    <div className="mt-1 font-mono text-lg font-semibold">
                      {payload.overview.totalFindings}
                    </div>
                  </div>
                  <div className="rounded-md border border-[var(--border)] p-3">
                    <div className="text-[11px] text-[var(--text-muted)]">Uptime</div>
                    <div className="mt-1 font-mono text-lg font-semibold">
                      {payload.overview.uptimePct !== null ? `${payload.overview.uptimePct}%` : "—"}
                    </div>
                  </div>
                </div>

                {runPoints.length >= 2 && (
                  <TrendLineChart
                    title="Report Health Trajectory"
                    unit="/100"
                    points={runPoints}
                    minValue={0}
                    maxValue={100}
                  />
                )}

                {payload.recommendedActions.length > 0 && (
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-subtle)]">
                      Recommended Next Actions
                    </div>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-[var(--text-muted)]">
                      {payload.recommendedActions.map((act, i) => (
                        <li key={i}>{act}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {payload.topFindings.length > 0 && (
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-subtle)]">
                      Top Evidence Findings ({payload.topFindings.length})
                    </div>
                    <div className="mt-2 divide-y divide-[var(--border)] rounded-md border border-[var(--border)]">
                      {payload.topFindings.slice(0, 8).map((f) => (
                        <div key={f.id} className="px-3 py-2 text-xs">
                          <div className="flex items-center gap-2">
                            <StatusBadge status={f.severity} />
                            <span className="font-medium">{f.title}</span>
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-[var(--text-subtle)]">
                            {f.pageUrl}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </Panel>
            )}
          </div>
        </div>
      )}

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Generate Intelligence Report"
      >
        <form onSubmit={generateReport} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Title</label>
            <Input required value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
                Report Type
              </label>
              <Select
                value={reportType}
                onChange={(e) => setReportType(e.target.value as typeof reportType)}
              >
                <option value="executive">Executive Summary</option>
                <option value="health">Website Health</option>
                <option value="competitor">Competitor Intel</option>
                <option value="regression">Regression Analysis</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
                Lookback (days)
              </label>
              <Input
                type="number"
                min={1}
                max={365}
                value={periodDays}
                onChange={(e) => setPeriodDays(Number(e.target.value))}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={generating}>
              {generating ? "Compiling..." : "Compile Report"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
