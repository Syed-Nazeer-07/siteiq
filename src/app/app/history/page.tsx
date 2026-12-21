"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { GitCompare, History } from "lucide-react";
import { Button, EmptyState, Panel, Select, StatusBadge } from "@/components/ui/primitives";
import type { FindingRecord, TestRunRecord } from "@/lib/db/types";

interface RunComparePayload {
  baseRun: TestRunRecord;
  targetRun: TestRunRecord;
  scoreDelta: number | null;
  newFindings: FindingRecord[];
  resolvedFindings: FindingRecord[];
  unchangedCount: number;
}

export default function TestHistoryPage() {
  const [runs, setRuns] = useState<TestRunRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [baseId, setBaseId] = useState("");
  const [targetId, setTargetId] = useState("");
  const [comparison, setComparison] = useState<RunComparePayload | null>(null);

  useEffect(() => {
    const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}&limit=50` : "?limit=50";
    fetch(`/api/runs${qs}`)
      .then((r) => r.json())
      .then((d: { items?: TestRunRecord[] }) => {
        const list = d.items ?? [];
        setRuns(list);
        if (list.length >= 2 && !baseId && !targetId) {
          setTargetId(list[0]!.id);
          setBaseId(list[1]!.id);
        }
      })
      .catch(() => {});
  }, [statusFilter, baseId, targetId]);

  const compareRuns = async () => {
    if (!baseId || !targetId || baseId === targetId) return;
    const res = await fetch(`/api/runs/compare?base=${baseId}&target=${targetId}`);
    if (res.ok) {
      setComparison((await res.json()) as RunComparePayload);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Test History</h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Browse historical runs, inspect findings, and compare sessions for regressions.
          </p>
        </div>
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-44"
        >
          <option value="">All statuses</option>
          <option value="completed">Completed</option>
          <option value="failed">Failed</option>
          <option value="running">Running</option>
          <option value="stopped">Stopped</option>
        </Select>
      </div>

      {runs.length >= 2 && (
        <Panel className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <GitCompare className="h-4 w-4 text-[var(--accent)]" />
              Compare Two Sessions
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={baseId}
                onChange={(e) => setBaseId(e.target.value)}
                className="w-56"
              >
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    Base: {new Date(r.created_at).toLocaleDateString()} ({r.health_score ?? "—"})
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
                    Target: {new Date(r.created_at).toLocaleDateString()} ({r.health_score ?? "—"})
                  </option>
                ))}
              </Select>
              <Button size="sm" onClick={compareRuns}>
                Compare Runs
              </Button>
            </div>
          </div>

          {comparison && (
            <div className="mt-4 grid gap-4 border-t border-[var(--border)] pt-4 text-xs sm:grid-cols-3">
              <div>
                <div className="text-[var(--text-muted)]">Health Score Delta</div>
                <div className="mt-1 font-mono text-base font-semibold">
                  {comparison.scoreDelta !== null
                    ? `${comparison.scoreDelta >= 0 ? "+" : ""}${comparison.scoreDelta}`
                    : "N/A"}
                </div>
              </div>
              <div>
                <div className="text-[var(--text-muted)]">New Regressions</div>
                <div className="mt-1 font-mono text-base font-semibold text-[var(--danger)]">
                  {comparison.newFindings.length}
                </div>
              </div>
              <div>
                <div className="text-[var(--text-muted)]">Resolved Issues</div>
                <div className="mt-1 font-mono text-base font-semibold text-[var(--success)]">
                  {comparison.resolvedFindings.length}
                </div>
              </div>
            </div>
          )}
        </Panel>
      )}

      {runs.length === 0 ? (
        <EmptyState
          icon={<History className="h-5 w-5" />}
          title="No test history recorded"
          description="Executed test runs and regression histories will appear here."
        />
      ) : (
        <Panel className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-[11px] text-[var(--text-muted)]">
              <tr>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Target URL</th>
                <th className="px-4 py-3">Mode</th>
                <th className="px-4 py-3">Health</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {runs.map((run) => (
                <tr key={run.id} className="hover:bg-[var(--bg-subtle)]">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <StatusBadge status={run.status} />
                      {run.regression_detected && <StatusBadge status="regression" />}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono">{run.target_url}</td>
                  <td className="px-4 py-3 font-mono uppercase text-[var(--text-muted)]">
                    {run.mode}
                  </td>
                  <td className="px-4 py-3 font-mono font-semibold">
                    {run.health_score !== null ? `${run.health_score}/100` : "—"}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-[var(--text-subtle)]">
                    {new Date(run.created_at).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/app/live/${run.id}`}
                      className="font-medium text-[var(--accent)] hover:underline"
                    >
                      View Run
                    </Link>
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
