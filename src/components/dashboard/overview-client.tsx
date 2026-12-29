"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { AppLink } from "@/components/ui/app-link";
import { AddWebsiteForm } from "@/components/testing/add-website-form";
import { Button, Panel, StatusBadge } from "@/components/ui/primitives";
import { formatUtcDateTime } from "@/lib/format-date";
import type { getWorkspaceDashboardData } from "@/lib/dashboard";
import type { FindingRecord } from "@/lib/db/types";

export type DashboardData = Awaited<ReturnType<typeof getWorkspaceDashboardData>>;
type Website = DashboardData["websites"][number];

const bare = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The same problem on several pages is one thing to fix. */
const distinct = (findings: FindingRecord[]) => [...new Map(findings.map((f) => [`${f.title}|${f.description}`, f])).values()];

import { runOutcome } from "@/lib/verdict";

const TONE: Record<string, string> = {
  completed: "var(--accent)",
  passed: "var(--accent)",
  incomplete: "var(--highlight)",
  failed: "var(--spark)",
  blocked_by_captcha: "var(--spark)",
  running: "var(--highlight)",
  queued: "var(--highlight)",
  paused: "var(--highlight)",
};

function Shot({ id, alt, className = "" }: { id: string; alt: string; className?: string }) {
  return <img src={`/api/screenshots/${id}`} alt={alt} loading="lazy" className={`aspect-[16/10] w-full object-cover object-top ${className}`} />;
}

const CHECKS = ["Links and images", "Accessibility", "Desktop, tablet and phone", "Clicks through your pages"];

function WebsiteReport({ site, starting, onTest }: { site: Website; starting: boolean; onTest: () => void }) {
  const { report, lastRun } = site;
  const issues = report ? distinct(report.findings) : [];
  const metrics = report?.metrics;
  // Only what the test measured and found clean. A test that opened no page measured nothing.
  const passed = (
    metrics?.pagesCrawled
      ? [
          metrics.brokenLinks === 0 && metrics.linksChecked ? `${count(metrics.linksChecked, "link")} checked, none broken` : null,
          metrics.brokenImages === 0 ? "No broken images" : null,
          metrics.jsErrors === 0 ? "No script errors" : null,
          metrics.a11yIssues === 0 ? "No accessibility problems found" : null,
          metrics.responsiveIssues === 0 ? "Fits desktop, tablet and phone" : null,
        ]
      : []
  ).filter((line): line is string => line !== null);
  const tiles = report
    ? ([
        [issues.length, issues.length === 1 ? "issue to fix" : "issues to fix"],
        [metrics?.pagesCrawled, metrics?.pagesCrawled === 1 ? "page checked" : "pages checked"],
        [report.screenshots, report.screenshots === 1 ? "screenshot" : "screenshots"],
        [report.seconds === null ? undefined : `${report.seconds}s`, "test time"],
      ] as const).filter(([value]) => value !== undefined)
    : [];
  const unfinished = lastRun && lastRun.id !== report?.runId ? lastRun : null;
  const cover = report?.pages[0];

  return (
    <section className="min-w-0 space-y-5" aria-label={`Latest result for ${site.name}`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words text-3xl sm:text-4xl">{site.name}</h2>
          <p className="break-all text-sm text-[var(--text-muted)]">
            {bare(site.url)}
            {report?.finishedAt && `, tested ${formatUtcDateTime(report.finishedAt)}`}
          </p>
        </div>
        <div className="flex gap-2">
          {report && (
            <AppLink href={`/app/live/${report.runId}`} className="inline-flex h-10 items-center rounded-md border-2 border-[var(--rule)] px-4 text-sm font-bold hover:bg-[var(--surface-muted)]">
              Open report
            </AppLink>
          )}
          <Button disabled={starting} onClick={onTest}>
            {starting ? "Starting" : lastRun ? "Test again" : "Test it now"}
          </Button>
        </div>
      </div>

      {unfinished && (
        <AppLink
          href={`/app/live/${unfinished.id}`}
          className="flex flex-wrap items-center gap-3 rounded-md border-l-8 bg-[var(--bg-subtle)] px-4 py-3 text-sm hover:underline"
          style={{ borderColor: TONE[unfinished.status] ?? "var(--rule)" }}
        >
          <StatusBadge status={unfinished.status} />
          <span className="font-semibold">The newest test of this website has no finished result. Open it</span>
        </AppLink>
      )}

      {!report ? (
        <div className="rounded-md border-2 border-dashed border-[var(--border-strong)] px-6 py-14 text-center">
          <p className="display text-2xl">No finished test yet</p>
          <p className="mt-2 text-sm text-[var(--text-muted)]">Run one and its pages, problems and screenshots show up here.</p>
        </div>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-0.5 overflow-hidden rounded-md border-2 border-[var(--rule)] bg-[var(--rule)] sm:flex">
            {tiles.map(([value, name], i) => (
              <div
                key={name}
                className={`flex flex-1 flex-col-reverse justify-end px-4 py-3 ${i === 0 && issues.length > 0 ? "bg-[var(--highlight)] text-[#0c2226]" : "bg-[var(--surface)]"}`}
              >
                <dt className="text-sm font-bold">{name}</dt>
                <dd className="display text-4xl sm:text-5xl">{value}</dd>
              </div>
            ))}
          </dl>

          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="min-w-0">
              {cover ? (
                <>
                  <AppLink href={`/app/live/${report.runId}`} className="block overflow-hidden rounded-md border-2 border-[var(--rule)]">
                    <Shot id={cover.screenshotId} alt={`${cover.label} page as the test saw it`} />
                  </AppLink>
                  {report.pages.length > 1 && (
                    <ul className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-4">
                      {report.pages.slice(0, 8).map((page) => (
                        <li key={page.url} className="min-w-0">
                          <Shot id={page.screenshotId} alt="" className="rounded-[3px] border-2 border-[var(--rule)]" />
                          <span className="mt-1 block truncate text-xs font-bold" title={page.url}>
                            {page.label}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : (
                <p className="rounded-md bg-[var(--bg-subtle)] px-4 py-10 text-center text-sm text-[var(--text-muted)]">This test saved no screenshots.</p>
              )}
            </div>

            <div className="min-w-0 space-y-4">
              {issues.length > 0 && (
                <ul className="space-y-2">
                  {issues.slice(0, 4).map((f) => (
                    <li key={f.id}>
                      <AppLink href={`/app/live/${f.run_id}`} className="block rounded-md border-t-8 border-[var(--spark)] bg-[var(--danger-soft)] px-4 py-3 hover:underline">
                        <span className="block break-words font-bold">{f.title}</span>
                        <span className="mt-0.5 block break-words text-sm">{f.description}</span>
                      </AppLink>
                    </li>
                  ))}
                  {issues.length > 4 && <li className="text-sm font-bold">And {issues.length - 4} more in the report.</li>}
                </ul>
              )}
              {passed.length > 0 && (
                <div>
                  <h3 className="display mb-1 text-lg">Passed</h3>
                  <ul>
                    {passed.map((line) => (
                      <li key={line} className="flex items-center gap-2.5 border-b border-[var(--border)] py-2 text-sm font-semibold">
                        <span className="h-2.5 w-2.5 shrink-0 bg-[var(--accent)]" aria-hidden="true" />
                        {line}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}

export function OverviewClient({ initialData }: { initialData: DashboardData }) {
  const { stats, websites, recentRuns, recentFindings, recentCompetitorChanges, monitors } = initialData;
  const router = useRouter();
  const [starting, setStarting] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const first = websites.length === 0;

  // Opens on the website tested most recently.
  const newest = recentRuns[0]?.website_id;
  const selected = websites.find((w) => w.id === (selectedId ?? newest)) ?? websites[0];
  const issues = distinct(websites.flatMap((w) => w.report?.findings ?? []));
  const worst = recentFindings[0];
  const tested = websites.some((w) => w.report);
  const name = (websiteId: string, url: string) => websites.find((w) => w.id === websiteId)?.name ?? bare(url);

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
    <div className="space-y-10">
      <section className={`grid items-stretch gap-8 ${tested ? "lg:grid-cols-[minmax(0,1fr)_24rem]" : ""}`}>
        <div className="min-w-0">
          <h1 className="text-4xl sm:text-6xl xl:text-7xl">{first ? "Test your first website." : "Test a website."}</h1>
          <p className="mb-5 mt-3 text-base text-[var(--text-muted)] sm:text-lg">A real browser clicks through your site and shows what broke.</p>
          <AddWebsiteForm
            large
            submitLabel="Run test"
            askSignIn={false}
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
        </div>

        {tested && (
          <div className={`flex flex-col justify-center rounded-md px-6 py-6 text-[#0c2226] ${issues.length > 0 ? "bg-[var(--highlight)]" : "bg-[#bfe8d8]"}`}>
            <p className="display text-8xl leading-none">{issues.length}</p>
            <p className="display mt-2 text-2xl">{issues.length === 1 ? "issue to fix" : "issues to fix"}</p>
            {worst ? (
              <>
                <p className="mt-2 break-words text-sm font-semibold">
                  {worst.title} on {bare(worst.page_url)}
                </p>
                <AppLink href={`/app/live/${worst.run_id}`} className="mt-4 self-start rounded-md bg-[#0c2226] px-4 py-2 text-sm font-bold text-white hover:opacity-90">
                  View issue
                </AppLink>
              </>
            ) : (
              <p className="mt-2 text-sm font-semibold">The latest tests found nothing to fix.</p>
            )}
          </div>
        )}
      </section>

      {error && (
        <p role="alert" className="rounded-md bg-[var(--danger-soft)] px-4 py-3 text-sm font-semibold text-[var(--danger)]">
          {error}
        </p>
      )}

      {first && (
        <ol className="grid gap-4 md:grid-cols-3">
          {[
            ["1. It browses", "Loads your pages, follows links and checks phone and tablet sizes."],
            ["2. You watch", "Each click and page appears on screen as it happens."],
            ["3. You fix", "A list of what is broken, with screenshots from the test."],
          ].map(([step, text]) => (
            <li key={step} className="rounded-md border-2 border-t-[10px] border-[var(--rule)] p-5">
              <h2 className="text-xl">{step}</h2>
              <p className="mt-2 text-sm text-[var(--text-muted)]">{text}</p>
            </li>
          ))}
        </ol>
      )}

      {selected && (
        <div className="grid items-start gap-8 border-t-2 border-[var(--rule)] pt-8 lg:grid-cols-[17rem_minmax(0,1fr)]">
          <aside className="min-w-0">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h2 className="text-xl">Your websites</h2>
              <AppLink href="/app/projects" className="text-sm font-bold text-[var(--accent)] hover:underline">
                Manage
              </AppLink>
            </div>
            <ul className="grid gap-2 sm:grid-cols-2 lg:max-h-[38rem] lg:grid-cols-1 lg:overflow-y-auto">
              {websites.map((site) => {
                const on = site.id === selected.id;
                const open = site.report ? distinct(site.report.findings).length : 0;
                return (
                  <li key={site.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => setSelectedId(site.id)}
                      className={`w-full rounded-md border-2 px-4 py-3 text-left ${
                        on ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]" : "border-[var(--rule)] hover:bg-[var(--surface-muted)]"
                      }`}
                    >
                      <span className="display block truncate text-lg">{site.name}</span>
                      <span className={`block text-sm ${on ? "" : "text-[var(--text-muted)]"}`}>
                        {!site.lastRun
                          ? "Not tested yet"
                          : site.report
                            ? `${open === 0 ? "No issues" : count(open, "issue")}${site.lastRun.health_score !== null ? `, score ${site.lastRun.health_score}/100` : ""}`
                            : "No finished test yet"}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>
          <WebsiteReport key={selected.id} site={selected} starting={starting === selected.id} onTest={() => testAgain(selected.id)} />
        </div>
      )}

      {recentRuns.length > 0 && (
        <section>
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="text-xl">Recent tests</h2>
            <AppLink href="/app/history" className="text-sm font-bold text-[var(--accent)] hover:underline">
              All tests
            </AppLink>
          </div>
          <ul className="grid gap-5 sm:grid-cols-3">
            {recentRuns.map((run) => (
              <li key={run.id}>
                <AppLink
                  href={`/app/live/${run.id}`}
                  className="block overflow-hidden rounded-md border-2 border-t-[10px] border-[var(--rule)] hover:bg-[var(--surface-muted)]"
                  style={{ borderTopColor: TONE[runOutcome(run)] ?? "var(--rule)" }}
                >
                  {run.cover ? (
                    <Shot id={run.cover} alt="" />
                  ) : (
                    <span className="display flex aspect-[16/10] items-center justify-center bg-[var(--bg-subtle)] px-3 text-center text-2xl">
                      {run.status === "completed" ? "No screenshot" : run.status.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())}
                    </span>
                  )}
                  <span className="block border-t-2 border-[var(--rule)] px-4 py-3">
                    <span className="flex items-center justify-between gap-2">
                      <span className="display truncate text-lg">{name(run.website_id, run.target_url)}</span>
                      <StatusBadge status={run.regression_detected ? "regression" : runOutcome(run)} />
                    </span>
                    <span className="block text-xs text-[var(--text-muted)]">{formatUtcDateTime(run.created_at)}</span>
                  </span>
                </AppLink>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(monitors.length > 0 || recentCompetitorChanges.length > 0) && (
        <div className="grid items-start gap-6 md:grid-cols-2">
          {monitors.length > 0 && (
            <section>
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h2 className="text-xl">{stats.uptimePct !== null ? `Monitoring, ${stats.uptimePct}% up` : "Monitoring"}</h2>
                <AppLink href="/app/monitoring" className="text-sm font-bold text-[var(--accent)] hover:underline">
                  All monitors
                </AppLink>
              </div>
              <Panel className="divide-y divide-[var(--border)]">
                {monitors.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                    <span className="min-w-0 truncate font-semibold">{m.name}</span>
                    <StatusBadge status={m.last_status ?? "pending"} />
                  </div>
                ))}
              </Panel>
            </section>
          )}
          {recentCompetitorChanges.length > 0 && (
            <section>
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h2 className="text-xl">Competitor changes</h2>
                <AppLink href="/app/competitors" className="text-sm font-bold text-[var(--accent)] hover:underline">
                  All competitors
                </AppLink>
              </div>
              <Panel className="divide-y divide-[var(--border)]">
                {recentCompetitorChanges.map((ch) => (
                  <div key={ch.id} className="px-5 py-3 text-sm">
                    <div className="font-bold">{ch.title}</div>
                    <div className="text-[var(--text-muted)]">{ch.summary}</div>
                  </div>
                ))}
              </Panel>
            </section>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-md bg-[var(--head)] px-6 py-4 text-sm font-semibold text-white">
        <span className="font-extrabold text-[var(--highlight)]">Every test checks</span>
        {CHECKS.map((check) => (
          <span key={check} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 bg-[var(--highlight)]" aria-hidden="true" />
            {check}
          </span>
        ))}
        {stats.totalRuns > 0 && monitors.length === 0 && (
          <AppLink href="/app/monitoring" className="ml-auto text-[var(--highlight)] underline">
            Set up monitoring
          </AppLink>
        )}
      </div>
    </div>
  );
}
