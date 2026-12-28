"use client";

import React from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  GitCompare,
  Check,
  Play,
} from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { TrendLineChart, type ChartPoint } from "@/components/charts/interactive-charts";
import { EmptyState, Panel, StatusBadge } from "@/components/ui/primitives";
import { formatUtcDateTime, formatUtcTime } from "@/lib/format-date";
import type {
  CompetitorChangeRecord,
  FindingRecord,
  MonitoringConfigRecord,
  TestRunRecord,
} from "@/lib/db/types";

export interface DashboardData {
  stats: {
    projectsCount: number;
    websitesCount: number;
    totalRuns: number;
    avgHealthScore: number | null;
    openFindingsCount: number;
    criticalFindingsCount: number;
    competitorsCount: number;
    monitorsCount: number;
    uptimePct: number | null;
    unreadNotifications: number;
    reportsCount: number;
  };
  recentRuns: TestRunRecord[];
  recentFindings: FindingRecord[];
  recentCompetitorChanges: CompetitorChangeRecord[];
  monitors: MonitoringConfigRecord[];
}

export function OverviewClient({ initialData }: { initialData: DashboardData }) {
  const data = initialData;
  const { stats } = data;

  const chronoRuns = [...data.recentRuns].reverse();
  const healthPoints: ChartPoint[] = chronoRuns
    .filter((r) => r.health_score !== null)
    .map((r) => ({
      label: formatUtcTime(r.created_at),
      value: r.health_score ?? 0,
    }));
  const loadPoints: ChartPoint[] = chronoRuns
    .filter((r) => (r.metrics_json?.loadEventMs ?? 0) > 0)
    .map((r) => ({
      label: formatUtcTime(r.created_at),
      value: r.metrics_json?.loadEventMs ?? 0,
    }));

  const steps = [
    { done: stats.websitesCount > 0, label: "Add a website", href: "/app/projects" },
    { done: stats.totalRuns > 0, label: "Run your first test", href: "/app/testing" },
    { done: stats.monitorsCount > 0, label: "Set up a monitor", href: "/app/monitoring" },
  ];
  const nextStep = steps.find((step) => !step.done);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        description="How your websites are doing, based on the tests and monitors you have run."
        actions={
          <Link
            href="/app/testing"
            className="inline-flex h-10 items-center gap-2 rounded-[4px] bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
          >
            <Play className="h-4 w-4" />
            New test
          </Link>
        }
      />

      {nextStep && (
        <Panel className="p-5">
          <h2 className="text-lg font-bold">Finish setting up</h2>
          <ol className="mt-3 grid gap-2 sm:grid-cols-3">
            {steps.map((step, i) => (
              <li key={step.label}>
                <Link
                  href={step.href}
                  className={`flex items-center gap-3 rounded-[4px] border px-3 py-3 text-sm font-semibold hover:border-[var(--accent)] ${
                    step === nextStep ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-[var(--border)]"
                  }`}
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--surface-muted)] text-xs">
                    {step.done ? <Check className="h-4 w-4 text-[var(--success)]" aria-label="Done" /> : i + 1}
                  </span>
                  <span className={step.done ? "text-[var(--text-subtle)]" : ""}>{step.label}</span>
                </Link>
              </li>
            ))}
          </ol>
        </Panel>
      )}

      {/* Key Metrics */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Panel className="p-4">
          <div className="text-xs text-[var(--text-muted)]">Average health score</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-semibold tabular-nums">
              {stats.avgHealthScore !== null ? stats.avgHealthScore : "—"}
            </span>
            {stats.avgHealthScore !== null && (
              <span className="font-mono text-xs text-[var(--text-subtle)]">/ 100</span>
            )}
          </div>
          <div className="mt-1 text-xs text-[var(--text-subtle)]">
            From {stats.totalRuns} test {stats.totalRuns === 1 ? "run" : "runs"}
          </div>
        </Panel>

        <Panel className="p-4">
          <div className="text-xs text-[var(--text-muted)]">Open issues</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums">{stats.openFindingsCount}</div>
          <div className="mt-1 text-xs text-[var(--text-subtle)]">
            {stats.criticalFindingsCount} critical / high priority
          </div>
        </Panel>

        <Panel className="p-4">
          <div className="text-xs text-[var(--text-muted)]">Uptime</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums">
            {stats.uptimePct !== null ? `${stats.uptimePct}%` : "—"}
          </div>
          <div className="mt-1 text-xs text-[var(--text-subtle)]">
            Monitors set up: {stats.monitorsCount}
          </div>
        </Panel>

        <Panel className="p-4">
          <div className="text-xs text-[var(--text-muted)]">Sites tracked</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums">
            {stats.websitesCount + stats.competitorsCount}
          </div>
          <div className="mt-1 text-xs text-[var(--text-subtle)]">
            {stats.websitesCount} {stats.websitesCount === 1 ? "website" : "websites"}, {stats.competitorsCount}{" "}
            {stats.competitorsCount === 1 ? "competitor" : "competitors"}
          </div>
        </Panel>
      </div>

      {/* Historical Trend Charts (shown when >= 2 real points exist) */}
      {(healthPoints.length >= 2 || loadPoints.length >= 2) && (
        <div className="grid gap-4 lg:grid-cols-2">
          <TrendLineChart
            title="Health score over time"
            unit="/100"
            points={healthPoints}
            minValue={0}
            maxValue={100}
          />
          <TrendLineChart
            title="Page load time"
            unit="ms"
            points={loadPoints}
            minValue={0}
          />
        </div>
      )}

      {/* Main Content Grid */}
      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        <Panel className="min-w-0 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
            <h2 className="text-sm font-semibold">Recent test runs</h2>
            <Link
              href="/app/history"
              className="inline-flex items-center gap-1 text-xs text-[var(--accent)] hover:underline"
            >
              All runs <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          {data.recentRuns.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<Play className="h-4 w-4" />}
                title="No test runs yet"
                description="Add a website and run a test to see its results here."
                action={
                  <Link
                    href="/app/testing"
                    className="inline-flex h-10 items-center rounded-[4px] bg-[var(--accent)] px-3 text-xs font-medium text-[var(--on-accent)]"
                  >
                    New test
                  </Link>
                }
              />
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {data.recentRuns.map((run) => (
                <Link
                  key={run.id}
                  href={`/app/live/${run.id}`}
                  className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-[var(--bg-subtle)]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <StatusBadge status={run.status} />
                      <span className="font-mono text-xs uppercase text-[var(--text-subtle)]">
                        {run.mode}
                      </span>
                      {run.regression_detected && <StatusBadge status="regression" />}
                    </div>
                    <div className="mt-1 truncate font-mono text-xs text-[var(--text)]">
                      {run.target_url}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-mono text-sm font-semibold tabular-nums">
                      {run.health_score !== null ? `${run.health_score}/100` : "—"}
                    </div>
                    <div className="text-xs text-[var(--text-subtle)]">
                      {formatUtcDateTime(run.created_at)}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </Panel>

        <Panel className="min-w-0 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
            <h2 className="text-sm font-semibold">Open issues</h2>
            <span className="font-mono text-xs text-[var(--text-subtle)]">
              {data.recentFindings.length} shown
            </span>
          </div>
          {data.recentFindings.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<AlertTriangle className="h-4 w-4" />}
                title="No open findings"
                description="Issues discovered during browser runs appear here with URL, selector, and screenshot evidence."
              />
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {data.recentFindings.map((f) => (
                <Link
                  key={f.id}
                  href={`/app/live/${f.run_id}`}
                  className="block px-4 py-3 hover:bg-[var(--bg-subtle)]"
                >
                  <div className="flex items-center gap-2">
                    <StatusBadge status={f.severity} />
                    <span className="font-mono text-xs text-[var(--text-subtle)]">
                      {f.category}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-medium text-[var(--text)]">{f.title}</div>
                  <div className="mt-0.5 truncate font-mono text-xs text-[var(--text-subtle)]">
                    {f.page_url}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel className="min-w-0">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
            <h2 className="text-sm font-semibold">Competitor changes</h2>
            <Link
              href="/app/competitors"
              className="inline-flex items-center gap-1 text-xs text-[var(--accent)] hover:underline"
            >
              All competitors <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          {data.recentCompetitorChanges.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<GitCompare className="h-4 w-4" />}
                title="No competitor changes detected"
                description="Add a competitor and capture at least two snapshots to compare pricing, features, and copy."
              />
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {data.recentCompetitorChanges.map((ch) => (
                <div key={ch.id} className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <StatusBadge status={ch.severity} />
                    <span className="font-mono text-xs uppercase text-[var(--text-subtle)]">
                      {ch.category}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-medium">{ch.title}</div>
                  <div className="mt-0.5 text-xs text-[var(--text-muted)]">{ch.summary}</div>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel className="min-w-0">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
            <h2 className="text-sm font-semibold">Monitors</h2>
            <Link
              href="/app/monitoring"
              className="inline-flex items-center gap-1 text-xs text-[var(--accent)] hover:underline"
            >
              All monitors <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          {data.monitors.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<Activity className="h-4 w-4" />}
                title="No monitors configured"
                description="Schedule uptime, TLS/SSL expiry, performance, content, or regression checks."
              />
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {data.monitors.map((m) => (
                <div key={m.id} className="flex items-center justify-between px-4 py-3 text-xs">
                  <div>
                    <div className="font-medium">{m.name}</div>
                    <div className="font-mono text-xs text-[var(--text-subtle)]">
                      {m.check_type} · every {m.frequency_minutes}m
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {m.last_response_ms !== null && (
                      <span className="font-mono text-xs text-[var(--text-muted)]">
                        {m.last_response_ms}ms
                      </span>
                    )}
                    <StatusBadge status={m.last_status ?? "pending"} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
