"use client";

import { AppLink } from "@/components/ui/app-link";
import { Facts } from "@/components/ui/facts";
import { PageHeader } from "@/components/ui/page-header";
import React, { useState } from "react";
import { GitCompare } from "lucide-react";
import { TrendLineChart, type ChartPoint } from "@/components/charts/interactive-charts";
import { Button, EmptyState, Panel, Select, StatusBadge } from "@/components/ui/primitives";
import { formatUtcDate, formatUtcDateTime, formatUtcTime } from "@/lib/format-date";
import type { FindingRecord, TestRunRecord } from "@/lib/db/types";
import { runOutcome } from "@/lib/verdict";

interface RunComparePayload {
  baseRun: TestRunRecord;
  targetRun: TestRunRecord;
  scoreDelta: number | null;
  newFindings: FindingRecord[];
  resolvedFindings: FindingRecord[];
  unchangedCount: number;
}

export function HistoryClient({ initialRuns }: { initialRuns: TestRunRecord[] }) {
  const [runs, setRuns] = useState<TestRunRecord[]>(initialRuns);
  const [statusFilter, setStatusFilter] = useState("");
  const [baseId, setBaseId] = useState(initialRuns[1]?.id ?? "");
  const [targetId, setTargetId] = useState(initialRuns[0]?.id ?? "");
  const [comparison, setComparison] = useState<RunComparePayload | null>(null);

  const handleFilterChange = async (nextStatus: string) => {
    setStatusFilter(nextStatus);
    if (!nextStatus) {
      setRuns(initialRuns);
      return;
    }
    try {
      // Filtered here, on the word shown: a failed test is stored as a completed run.
      const r = await fetch("/api/runs?limit=50");
      const d = (await r.json()) as { items?: TestRunRecord[] };
      setRuns((d.items ?? []).filter((run) => runOutcome(run) === nextStatus));
    } catch {
      // Keep current list on transient error
    }
  };

  const compareRuns = async () => {
    if (!baseId || !targetId || baseId === targetId) return;
    const res = await fetch(`/api/runs/compare?base=${baseId}&target=${targetId}`);
    if (res.ok) {
      setComparison((await res.json()) as RunComparePayload);
    }
  };

  const chrono = [...runs].reverse();
  const scorePoints: ChartPoint[] = chrono
    .filter((r) => r.health_score !== null)
    .map((r) => ({
      label: formatUtcTime(r.created_at),
      value: r.health_score ?? 0,
    }));
  const loadPoints: ChartPoint[] = chrono
    .filter((r) => (r.metrics_json?.loadEventMs ?? 0) > 0)
    .map((r) => ({
      label: formatUtcTime(r.created_at),
      value: r.metrics_json?.loadEventMs ?? 0,
    }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Past tests"
        description="Open one to see its steps, screenshots and findings."
        actions={
          <Select
          value={statusFilter}
          onChange={(e) => void handleFilterChange(e.target.value)}
          className="w-44"
        >
          <option value="">All statuses</option>
          <option value="passed">Passed</option>
          <option value="failed">Failed</option>
          <option value="incomplete">Not fully tested</option>
          <option value="running">Running</option>
          <option value="stopped">Stopped</option>
        </Select>
        }
      />

      {runs.length > 0 && (
        <Facts
          items={[
            { title: runs.length, text: runs.length === 1 ? "test listed" : "tests listed" },
            { title: runs.filter((r) => r.status === "completed").length, text: "completed" },
            { title: runs.filter((r) => r.status === "failed" || r.status === "blocked_by_captcha").length, text: "did not finish" },
          ]}
        />
      )}

      {(scorePoints.length >= 2 || loadPoints.length >= 2) && (
        <div className="grid gap-4 lg:grid-cols-2">
          <TrendLineChart
            title="Historical Health Score"
            unit="/100"
            points={scorePoints}
            minValue={0}
            maxValue={100}
          />
          <TrendLineChart title="Page Load Time" unit="ms" points={loadPoints} minValue={0} />
        </div>
      )}

      {runs.length >= 2 && (
        <Panel className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <GitCompare className="h-4 w-4 text-[var(--accent)]" />
              Compare two runs
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={baseId}
                onChange={(e) => setBaseId(e.target.value)}
                className="w-56"
              >
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    Base: {formatUtcDate(r.created_at)} ({r.health_score ?? "—"})
                  </option>
                ))}
              </Select>
              <Select
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="w-56"
              >
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    Target: {formatUtcDate(r.created_at)} ({r.health_score ?? "—"})
                  </option>
                ))}
              </Select>
              <Button size="sm" onClick={compareRuns}>
                Compare
              </Button>
            </div>
          </div>

          {comparison && (
            <div className="mt-4 grid gap-4 border-t border-[var(--border)] pt-4 text-xs sm:grid-cols-3">
              <div>
                <div className="text-[var(--text-muted)]">Health Score Delta</div>
                <div className="mt-1 text-base font-semibold">
                  {comparison.scoreDelta !== null
                    ? `${comparison.scoreDelta >= 0 ? "+" : ""}${comparison.scoreDelta}`
                    : "N/A"}
                </div>
              </div>
              <div>
                <div className="text-[var(--text-muted)]">New issues</div>
                <div className="mt-1 text-base font-semibold text-[var(--danger)]">
                  {comparison.newFindings.length}
                </div>
              </div>
              <div>
                <div className="text-[var(--text-muted)]">Resolved Issues</div>
                <div className="mt-1 text-base font-semibold text-[var(--success)]">
                  {comparison.resolvedFindings.length}
                </div>
              </div>
            </div>
          )}
        </Panel>
      )}

      {runs.length === 0 ? (
        <EmptyState
          title="No runs yet"
          description="Start a test and it appears here."
        />
      ) : (
        <Panel className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-xs text-[var(--text-muted)]">
              <tr>
                <th className="px-3 py-3 sm:px-4">Status</th>
                <th className="px-3 py-3 sm:px-4">Target URL</th>
                <th className="hidden px-3 py-3 sm:px-4 md:table-cell">Mode</th>
                <th className="px-3 py-3 sm:px-4">Health</th>
                <th className="hidden px-3 py-3 sm:px-4 md:table-cell">Load</th>
                <th className="hidden px-3 py-3 sm:px-4 md:table-cell">Created</th>
                <th className="px-3 py-3 sm:px-4 text-right"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {runs.map((run) => (
                <tr key={run.id} className="hover:bg-[var(--bg-subtle)]">
                  <td className="px-3 py-3 sm:px-4">
                    <div className="flex items-center gap-1.5">
                      <StatusBadge status={runOutcome(run)} />
                      {run.regression_detected && <StatusBadge status="regression" />}
                    </div>
                  </td>
                  <td className="break-all px-3 py-3 sm:px-4">{run.target_url}</td>
                  <td className="hidden px-3 py-3 sm:px-4 text-[var(--text-muted)] md:table-cell">
                    {run.mode}
                  </td>
                  <td className="px-3 py-3 sm:px-4 font-semibold">
                    {run.health_score !== null ? `${run.health_score}/100` : "—"}
                  </td>
                  <td className="hidden px-3 py-3 sm:px-4 text-[var(--text-muted)] md:table-cell">
                    {run.metrics_json?.loadEventMs ? `${run.metrics_json.loadEventMs}ms` : "—"}
                  </td>
                  <td className="hidden md:table-cell px-3 py-3 sm:px-4 text-xs text-[var(--text-subtle)]">
                    {formatUtcDateTime(run.created_at)}
                  </td>
                  <td className="px-3 py-3 sm:px-4 text-right">
                    <AppLink
                      href={`/app/live/${run.id}`}
                      className="font-medium text-[var(--accent)] hover:underline"
                    >
                      Open
                    </AppLink>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
    </div>
  );
}
