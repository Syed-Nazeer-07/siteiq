"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AddWebsiteForm, type AddedWebsite } from "@/components/testing/add-website-form";
import { Button, Panel, StatusBadge } from "@/components/ui/primitives";
import { formatUtcDateTime } from "@/lib/format-date";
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
  websites: Array<AddedWebsite & { lastRun: TestRunRecord | null }>;
  recentRuns: TestRunRecord[];
  recentFindings: FindingRecord[];
  recentCompetitorChanges: CompetitorChangeRecord[];
  monitors: MonitoringConfigRecord[];
}

const bare = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");

function Section({ title, href, linkText, children }: { title: string; href?: string; linkText?: string; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="text-base font-semibold">{title}</h2>
        {href && (
          <Link href={href} className="text-sm font-medium text-[var(--accent)] hover:underline">
            {linkText}
          </Link>
        )}
      </div>
      <Panel className="divide-y divide-[var(--border)] overflow-hidden">{children}</Panel>
    </section>
  );
}

export function OverviewClient({ initialData }: { initialData: DashboardData }) {
  const { stats, websites, recentRuns, recentFindings, recentCompetitorChanges, monitors } = initialData;
  const router = useRouter();
  const [starting, setStarting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const first = websites.length === 0;

  const startTest = async (websiteId: string) => {
    const res = await fetch("/api/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ websiteId, mode: "auto" }),
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as { run?: { id: string }; error?: string } | null;
    if (!data?.run) throw new Error(data?.error ?? "Could not start the test. Try again.");
    router.push(`/app/live/${data.run.id}`);
  };

  const testAgain = async (websiteId: string) => {
    setStarting(websiteId);
    setError(null);
    try {
      await startTest(websiteId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the test. Try again.");
      setStarting(null);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-10">
      <section className={first ? "pt-6 sm:pt-12" : ""}>
        <h1 className="text-2xl font-semibold sm:text-3xl">{first ? "Test your first website" : "Test a website"}</h1>
        <p className="mb-4 mt-1.5 text-sm text-[var(--text-muted)]">
          Paste its address. SiteIQ opens it in a real browser and you watch it work.
        </p>
        <AddWebsiteForm
          large
          submitLabel="Run test"
          existing={websites}
          onAdded={async (website) => {
            try {
              await startTest(website.id);
            } catch (err) {
              // The website is saved even though the test did not start.
              router.refresh();
              throw err;
            }
          }}
        />
        {first && (
          <ol className="mt-10 grid gap-6 border-t border-[var(--border)] pt-6 text-sm sm:grid-cols-3">
            {[
              ["1. It browses", "Loads your pages, follows links and checks phone and tablet sizes."],
              ["2. You watch", "Each click and page appears on screen as it happens."],
              ["3. You fix", "A list of what is broken, with a screenshot for each."],
            ].map(([step, text]) => (
              <li key={step}>
                <div className="font-semibold">{step}</div>
                <p className="mt-1 text-[var(--text-muted)]">{text}</p>
              </li>
            ))}
          </ol>
        )}
      </section>

      {error && (
        <p role="alert" className="rounded-lg bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
          {error}
        </p>
      )}

      {!first && (
        <Section title="Your websites" href="/app/projects" linkText="Manage">
          {websites.map((site) => (
            <div key={site.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
              <div className="min-w-0 flex-1 basis-44">
                <div className="truncate font-semibold">{site.name}</div>
                <div className="truncate text-sm text-[var(--text-muted)]">{bare(site.url)}</div>
              </div>
              {site.lastRun ? (
                <Link href={`/app/live/${site.lastRun.id}`} className="flex items-center gap-2 text-sm hover:underline">
                  {site.lastRun.health_score !== null ? (
                    <span className="font-semibold tabular-nums">{site.lastRun.health_score}/100</span>
                  ) : (
                    <StatusBadge status={site.lastRun.status} />
                  )}
                  <span className="text-[var(--text-muted)]">see result</span>
                </Link>
              ) : (
                <span className="text-sm text-[var(--text-subtle)]">Not tested yet</span>
              )}
              <Button size="sm" variant="secondary" disabled={starting !== null} onClick={() => testAgain(site.id)}>
                {starting === site.id ? "Starting" : site.lastRun ? "Test again" : "Test"}
              </Button>
            </div>
          ))}
        </Section>
      )}

      {recentFindings.length > 0 && (
        <Section title={`To fix (${stats.openFindingsCount})`}>
          {recentFindings.slice(0, 5).map((f) => (
            <Link key={f.id} href={`/app/live/${f.run_id}`} className="flex items-start gap-3 px-5 py-3 hover:bg-[var(--bg-subtle)]">
              <StatusBadge status={f.severity} className="mt-0.5 shrink-0" />
              <span className="min-w-0">
                <span className="block break-words text-sm font-medium">{f.title}</span>
                <span className="block truncate text-xs text-[var(--text-subtle)]">{bare(f.page_url)}</span>
              </span>
            </Link>
          ))}
        </Section>
      )}

      {recentRuns.length > 0 && (
        <Section title="Recent tests" href="/app/history" linkText="All tests">
          {recentRuns.map((run) => (
            <Link key={run.id} href={`/app/live/${run.id}`} className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-[var(--bg-subtle)]">
              <StatusBadge status={run.status} />
              {run.regression_detected && <StatusBadge status="regression" />}
              <span className="min-w-0 flex-1 truncate">{bare(run.target_url)}</span>
              <span className="shrink-0 text-xs text-[var(--text-subtle)]">{formatUtcDateTime(run.created_at)}</span>
            </Link>
          ))}
        </Section>
      )}

      {monitors.length > 0 && (
        <Section title={stats.uptimePct !== null ? `Monitoring, ${stats.uptimePct}% up` : "Monitoring"} href="/app/monitoring" linkText="All monitors">
          {monitors.map((m) => (
            <div key={m.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <span className="min-w-0 truncate">{m.name}</span>
              <StatusBadge status={m.last_status ?? "pending"} />
            </div>
          ))}
        </Section>
      )}

      {recentCompetitorChanges.length > 0 && (
        <Section title="Competitor changes" href="/app/competitors" linkText="All competitors">
          {recentCompetitorChanges.map((ch) => (
            <div key={ch.id} className="px-5 py-3 text-sm">
              <div className="font-medium">{ch.title}</div>
              <div className="text-[var(--text-muted)]">{ch.summary}</div>
            </div>
          ))}
        </Section>
      )}

      {stats.totalRuns > 0 && monitors.length === 0 && (
        <p className="text-sm text-[var(--text-muted)]">
          Want to hear when your site goes down or changes?{" "}
          <Link href="/app/monitoring" className="font-medium text-[var(--accent)] hover:underline">
            Set up monitoring
          </Link>
        </p>
      )}
    </div>
  );
}
