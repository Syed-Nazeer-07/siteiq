"use client";

import React, { useEffect, useState } from "react";
import { Download, FileBarChart2, Plus } from "lucide-react";
import {
  Button,
  Dialog,
  EmptyState,
  Input,
  Panel,
  Select,
  StatusBadge,
} from "@/components/ui/primitives";
import type { ReportRecord } from "@/lib/db/types";
import type { CompiledReportPayload } from "@/lib/reports/compiler";

export default function ReportsPage() {
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState("Monthly Website & Competitor Intelligence Report");
  const [reportType, setReportType] = useState<"executive" | "health" | "competitor" | "regression">(
    "executive"
  );
  const [periodDays, setPeriodDays] = useState(30);
  const [generating, setGenerating] = useState(false);

  const loadReports = async () => {
    const res = await fetch("/api/reports");
    const json = (await res.json()) as { reports?: ReportRecord[] };
    const list = json.reports ?? [];
    setReports(list);
    if (list[0] && !selectedId) setSelectedId(list[0].id);
  };

  useEffect(() => {
    fetch("/api/reports")
      .then((r) => r.json())
      .then((json: { reports?: ReportRecord[] }) => {
        const list = json.reports ?? [];
        setReports(list);
        if (list[0]) setSelectedId((prev) => prev || list[0]!.id);
      })
      .catch(() => {});
  }, []);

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
        setSelectedId(json.report.id);
        await loadReports();
      }
    } finally {
      setGenerating(false);
    }
  };

  const selected = reports.find((r) => r.id === selectedId) ?? null;
  const payload = selected
    ? (selected.payload_json as unknown as CompiledReportPayload)
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Reports</h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Generate evidence-backed executive reports, revisit history, and export PDF or CSV documents.
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" />
          Generate Report
        </Button>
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
                  {new Date(r.created_at).toLocaleString()}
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
                      Generated {new Date(selected.created_at).toLocaleString()} · AI Engine:{" "}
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
            <Input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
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
