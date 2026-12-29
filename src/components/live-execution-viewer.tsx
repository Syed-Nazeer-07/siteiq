"use client";

import React, { useEffect, useRef, useState } from "react";
import { runOutcome } from "@/lib/verdict";
import { SignInPrompt } from "@/components/live/sign-in-prompt";
import { buildPlaywrightTest } from "@/lib/export/playwright-test";
import { useRouter } from "next/navigation";
import { Download, Pause, Play, Square } from "lucide-react";
import { AppLink } from "@/components/ui/app-link";
import { BrowserStage } from "@/components/live/browser-stage";
import { stepName } from "@/components/live/step-names";
import { Button, Panel, StatusBadge } from "@/components/ui/primitives";
import { pagesSeen } from "@/lib/run-pages";
import { useStoredFlag } from "@/lib/use-stored-flag";
import type {
  ExecutionStepRecord,
  FindingRecord,
  ScreenshotRecord,
  TestRunRecord,
} from "@/lib/db/types";

interface StreamPayload {
  run: TestRunRecord;
  steps: ExecutionStepRecord[];
  findings: FindingRecord[];
  screenshots: ScreenshotRecord[];
}

const ACTIVE = new Set(["queued", "running", "paused"]);

const SEVERITY_ORDER = ["critical", "high", "medium", "low", "info"];

/** The same problem on several pages is one thing to fix, so show it once. */
function FindingsList({
  findings,
  isActive,
  untested,
}: {
  findings: FindingRecord[];
  isActive: boolean;
  untested: number;
}) {
  const groups = new Map<string, FindingRecord[]>();
  for (const f of findings) {
    const key = `${f.title}|${f.description}`;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  const rank = (f: FindingRecord) => SEVERITY_ORDER.indexOf(f.severity);
  const sorted = [...groups.values()].sort((a, b) => rank(a[0]!) - rank(b[0]!));

  return (
    <Panel>
      <h2 className="border-b-2 border-[var(--rule)] px-4 py-3 text-xl">
        {sorted.length === 1 ? "1 issue to fix" : `${sorted.length} issues to fix`}
      </h2>
      {untested > 0 && (
        <p className="border-b border-[var(--border)] bg-[var(--warning-soft)] px-4 py-3 text-sm">
          {untested === 1 ? "1 step was" : `${untested} steps were`} not tested. Look for &quot;Skipped&quot; in the step list to
          see why.
        </p>
      )}
      {sorted.length === 0 ? (
        <p className="p-4 text-sm text-[var(--text-muted)]">
          {isActive ? "Nothing found so far. Issues appear here as SiteIQ finds them." : "No issues found in this run."}
        </p>
      ) : (
        <ul className="divide-y divide-[var(--border)]">
          {sorted.map((group) => {
            const first = group[0]!;
            const pages = [...new Set(group.map((f) => f.page_url))];
            return (
              <li key={first.id} className="space-y-2 px-4 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={first.severity} />
                  <span className="font-semibold">{first.title}</span>
                </div>
                <p className="break-words text-sm text-[var(--text-muted)]">{first.description}</p>
                {first.ai_fix && (
                  <p className="rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-sm">
                    <span className="font-semibold">How to fix: </span>
                    {first.ai_fix}
                  </p>
                )}
                <details className="text-sm text-[var(--text-subtle)]">
                  <summary>{pages.length === 1 ? "On 1 page" : `On ${pages.length} pages`}</summary>
                  <ul className="mt-1 space-y-0.5 break-all text-xs">
                    {pages.map((page) => (
                      <li key={page}>{page}</li>
                    ))}
                  </ul>
                  {first.selector && <p className="mt-1 break-all text-xs">Element: {first.selector}</p>}
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

export function LiveExecutionViewer({
  runId,
  initialData,
}: {
  runId: string;
  initialData?: StreamPayload | null;
}) {
  const [data, setData] = useState<StreamPayload | null>(initialData ?? null);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [connection, setConnection] = useState<"live" | "reconnecting" | "lost">("live");
  const [attempt, setAttempt] = useState(0);
  const [controlPending, setControlPending] = useState<string | null>(null);
  const [now, setNow] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"issues" | "screenshots" | "summary">("issues");
  const [minimized, setMinimized] = useStoredFlag("siteiq_preview_minimized");
  const [wide, setWide] = useStoredFlag("siteiq_preview_wide");
  const stageArea = useRef<HTMLDivElement>(null);
  const stepList = useRef<HTMLOListElement>(null);

  const finished = data ? !ACTIVE.has(data.run.status) : false;
  // Fixed at first render: a later server refresh must not close the stream before its last frame.
  const [startedFinished] = useState(() => Boolean(initialData && !ACTIVE.has(initialData.run.status)));

  useEffect(() => {
    if (startedFinished) return;
    let closed = false;
    const es = new EventSource(`/api/runs/${runId}/stream`);
    es.onopen = () => setConnection("live");
    es.onerror = () => {
      // CONNECTING means the browser is retrying on its own; CLOSED means it gave up.
      setConnection(es.readyState === EventSource.CLOSED ? "lost" : "reconnecting");
    };
    es.addEventListener("snapshot", (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as StreamPayload;
        if (!closed) {
          setData(parsed);
          setControlPending(null);
          setConnection("live");
        }
      } catch {
        // Ignore a malformed frame; the next one replaces it.
      }
    });
    es.addEventListener("done", () => {
      es.close();
      setControlPending(null);
    });

    return () => {
      closed = true;
      es.close();
    };
  }, [runId, attempt, startedFinished]);

  useEffect(() => {
    if (finished) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const every = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, [finished]);

  const stepCount = data?.steps.length ?? 0;
  useEffect(() => {
    // Keep the newest step in view while following along.
    if (!selectedStepId && stepList.current) stepList.current.scrollTop = stepList.current.scrollHeight;
  }, [stepCount, selectedStepId]);

  const router = useRouter();
  const [starting, setStarting] = useState(false);

  const runAgain = async (websiteId: string, mode: string) => {
    setStarting(true);
    setError(null);
    const res = await fetch("/api/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ websiteId, mode }),
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as { run?: { id: string }; error?: string } | null;
    if (data?.run) {
      router.push(`/app/live/${data.run.id}`);
      return;
    }
    setError(data?.error ?? "Could not start the test. Try again.");
    setStarting(false);
  };

  const sendControl = async (signal: "pause" | "resume" | "stop") => {
    setControlPending(signal);
    setError(null);
    try {
      const res = await fetch(`/api/runs/${runId}/control`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signal }),
      });
      if (!res.ok) throw new Error();
    } catch {
      setControlPending(null);
      setError(`Could not ${signal} the run. Try again.`);
    }
  };

  if (!data) {
    return (
      <p className="text-sm text-[var(--text-muted)]">
        This run was not found in your workspace.{" "}
        <AppLink href="/app/history" className="font-semibold text-[var(--accent)] underline">
          See all runs
        </AppLink>
      </p>
    );
  }

  const { run, steps, findings, screenshots } = data;
  const isActive = ACTIVE.has(run.status);
  const withFrames = steps.filter((s) => s.screenshot_id);
  const selected = steps.find((s) => s.id === selectedStepId) ?? null;
  // A step without its own screenshot shows the one taken before it.
  const frame = selected
    ? [...withFrames].reverse().find((s) => s.step_number <= selected.step_number) ?? null
    : withFrames[withFrames.length - 1] ?? null;

  const started = new Date(run.started_at ?? run.created_at).getTime();
  const ended = run.completed_at ? new Date(run.completed_at).getTime() : now ?? started;
  const elapsed = Math.max(0, Math.round((ended - started) / 1000));
  const clock = `${String(Math.floor(elapsed / 60)).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`;

  const choose = (id: string) => {
    setSelectedStepId(id);
    setMinimized(false);
  };

  const metrics = run.metrics_json;
  const facts: Array<[string, number | undefined, string?]> = [
    ["Pages opened", metrics?.pagesCrawled],
    ["Links checked", metrics?.linksChecked],
    ["Broken links", metrics?.brokenLinks],
    ["Script errors", metrics?.jsErrors],
    ["Page load", metrics?.loadEventMs, " ms"],
  ];

  const issueList = [...new Map(findings.map((f) => [`${f.title}|${f.description}`, f])).values()];
  const { pages } = pagesSeen(steps);
  const exportable = !isActive && buildPlaywrightTest(findings).tests > 0;
  const host = URL.canParse(run.target_url) ? new URL(run.target_url).host : run.target_url;

  const tabs = [
    ["issues", `Issues (${issueList.length})`],
    ["screenshots", `Screenshots (${screenshots.length})`],
    ["summary", "Summary"],
  ] as const;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-[var(--rule)] pb-4">
        <div className="min-w-0">
          <h1 className="break-words text-3xl sm:text-4xl">
            {isActive ? "Testing" : "Test of"} {host}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <StatusBadge status={runOutcome(run)} />
            {isActive && steps.length > 0 && (
              <span className="rounded-[3px] bg-[var(--highlight)] px-2 py-0.5 text-xs font-extrabold text-[#0c2226]">Step {steps.length}</span>
            )}
            {run.health_score !== null && <span className="text-sm font-bold">{run.health_score}/100</span>}
            <span className="text-sm text-[var(--text-muted)]" title="Time since the run started">
              {run.status === "queued" ? "Waiting to start" : clock}
            </span>
            <span className="min-w-0 break-all text-sm text-[var(--text-muted)]">{run.target_url}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {exportable && (
            <a
              href={`/api/runs/${run.id}/export`}
              download
              className="inline-flex h-9 items-center gap-2 rounded-md border-2 border-[var(--rule,var(--border-strong))] bg-[var(--surface)] px-3 text-[13px] font-bold hover:bg-[var(--surface-muted)]"
            >
              <Download className="h-3.5 w-3.5" />
              Download Playwright test
            </a>
          )}
          {run.status === "running" && (
            <Button size="sm" variant="secondary" disabled={controlPending !== null} onClick={() => sendControl("pause")}>
              <Pause className="h-3.5 w-3.5" />
              {controlPending === "pause" ? "Pausing…" : "Pause"}
            </Button>
          )}
          {run.status === "paused" && (
            <Button size="sm" disabled={controlPending !== null} onClick={() => sendControl("resume")}>
              <Play className="h-3.5 w-3.5" />
              {controlPending === "resume" ? "Resuming…" : "Resume"}
            </Button>
          )}
          {isActive && (
            <Button size="sm" variant="danger" disabled={controlPending !== null} onClick={() => sendControl("stop")}>
              <Square className="h-3.5 w-3.5" />
              {controlPending === "stop" ? "Stopping…" : "Stop"}
            </Button>
          )}
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">{error}</p>}
      {isActive && connection !== "live" && (
        <p role="status" className="rounded-lg bg-[var(--warning-soft)] px-4 py-3 text-sm">
          {connection === "reconnecting"
            ? "Reconnecting. The test keeps running while you wait."
            : "Live updates stopped. The test keeps running."}
          {connection === "lost" && (
            <button type="button" className="ml-2 font-semibold underline" onClick={() => setAttempt((a) => a + 1)}>
              Reconnect
            </button>
          )}
        </p>
      )}
      {(run.status === "failed" || run.status === "blocked_by_captcha") && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
          {/* Runs saved before the launch fix hold the whole browser command line. */}
          <p className="min-w-0 break-words">
            {run.summary?.startsWith("browserType.launch")
              ? "The test browser could not start on the server. Run the test again."
              : run.summary || run.current_action}
          </p>
          <Button size="sm" variant="secondary" disabled={starting} onClick={() => runAgain(run.website_id, run.mode)}>
            {starting ? "Starting" : "Run again"}
          </Button>
        </div>
      )}
      {run.status === "completed" && metrics?.signInPage && !metrics.signedIn && <SignInPrompt run={run} />}
      {isActive && (
        <p className="border-l-8 border-[var(--highlight)] bg-[var(--bg-subtle)] px-4 py-2.5 text-base" aria-live="polite">
          <span className="font-extrabold">Now: </span>
          <span className="break-all">{run.current_action}</span>
        </p>
      )}

      {/* The browser comes first on a phone; on a wide screen the steps run down its left side. */}
      <div ref={stageArea} className={`grid gap-4 ${wide ? "" : "lg:grid-cols-[18rem_minmax(0,1fr)]"}`}>
        <div className={`min-w-0 space-y-4 ${wide ? "" : "lg:order-2"}`}>
          <BrowserStage
            frame={frame}
            totalSteps={steps.length}
            fallbackUrl={run.target_url}
            isActive={isActive}
            following={!selectedStepId}
            onFollow={() => setSelectedStepId(null)}
            minimized={minimized}
            onMinimize={setMinimized}
            wide={wide}
            onWide={setWide}
          />

          {(pages.length > 0 || (isActive && issueList.length > 0)) && (
            <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
              {pages.length > 0 && (
                <div className="min-w-0 flex-1">
                  <h2 className="mb-2 text-lg">{pages.length === 1 ? "1 page seen" : `${pages.length} pages seen`}</h2>
                  <ul className="flex gap-3 overflow-x-auto pb-1">
                    {pages.map((page) => (
                      <li key={page.url} className="w-36 shrink-0">
                        <button
                          type="button"
                          title={page.url}
                          className="block w-full text-left"
                          onClick={() => {
                            const step = withFrames.find((s) => s.screenshot_id === page.screenshotId);
                            if (step) choose(step.id);
                          }}
                        >
                          <img
                            src={`/api/screenshots/${page.screenshotId}`}
                            alt=""
                            loading="lazy"
                            className={`aspect-[16/10] w-full rounded-[3px] border-2 object-cover object-top ${
                              frame?.screenshot_id === page.screenshotId ? "border-[var(--spark)]" : "border-[var(--rule)]"
                            }`}
                          />
                          <span className="mt-1 block truncate text-xs font-bold">{page.label}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {isActive && issueList.length > 0 && (
                <button
                  type="button"
                  onClick={() => setTab("issues")}
                  className="rounded-md bg-[var(--highlight)] px-5 py-4 text-left text-[#0c2226] xl:w-80 xl:shrink-0"
                >
                  <span className="display block text-2xl">{issueList.length === 1 ? "1 issue so far" : `${issueList.length} issues so far`}</span>
                  <span className="mt-1 block break-words text-sm font-semibold">{issueList[issueList.length - 1]!.title}</span>
                </button>
              )}
            </div>
          )}
        </div>

        <Panel className={`relative min-w-0 ${wide ? "" : "lg:order-1"}`}>
          {/* Absolute on wide screens so the list follows the browser's height instead of stretching it. */}
          <div className={`flex max-h-96 flex-col ${wide || minimized ? "" : "lg:absolute lg:inset-0 lg:max-h-none"}`}>
            <h2 className="border-b-2 border-[var(--rule)] px-3 py-2 text-lg">
              {steps.length === 1 ? "1 step" : `${steps.length} steps`}
            </h2>
            <ol ref={stepList} className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
              {steps.length === 0 && (
                <li className="p-2 text-sm text-[var(--text-muted)]">
                  {isActive ? "The first step appears once the page has loaded." : "No steps were recorded."}
                </li>
              )}
              {steps.map((step) => {
                const on = (selected ?? frame)?.id === step.id;
                return (
                  <li key={step.id}>
                    <button
                      type="button"
                      onClick={() => choose(step.id)}
                      aria-current={frame?.id === step.id ? "step" : undefined}
                      className={`w-full rounded-[3px] border-l-[6px] px-3 py-2 text-left ${
                        step.status === "failed"
                          ? "border-[var(--spark)]"
                          : step.status === "skipped"
                            ? "border-[var(--warning)]"
                            : "border-[var(--accent)]"
                      } ${on ? "bg-[var(--highlight)] text-[#0c2226]" : "hover:bg-[var(--surface-muted)]"}`}
                    >
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-bold">
                          {step.step_number}. {stepName(step.action)}
                        </span>
                        <span className={`shrink-0 text-xs ${step.status === "failed" ? "font-bold" : ""}`}>
                          {step.status === "failed" ? "Failed" : step.status === "skipped" ? "Skipped" : step.duration_ms > 0 ? `${step.duration_ms} ms` : ""}
                        </span>
                      </span>
                      <span className={`line-clamp-2 break-all text-xs ${on ? "" : "text-[var(--text-muted)]"}`}>{step.detail || step.target}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </Panel>
      </div>

      <div role="tablist" aria-label="Run output" className="flex gap-1 border-b-2 border-[var(--rule)]">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`tab-${key}`}
            aria-selected={tab === key}
            aria-controls="run-output"
            onClick={() => setTab(key)}
            className={`px-4 py-2 text-sm font-bold ${
              tab === key ? "rounded-t-md bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div id="run-output" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === "issues" && (
          <FindingsList
            findings={findings}
            isActive={isActive}
            untested={steps.filter((s) => s.status === "skipped").length}
          />
        )}

        {tab === "screenshots" &&
          (withFrames.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No screenshots yet.</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {withFrames.map((step) => (
                <li key={step.id}>
                  <button
                    type="button"
                    onClick={() => {
                      choose(step.id);
                      stageArea.current?.scrollIntoView({ block: "start" });
                    }}
                    className={`w-full overflow-hidden rounded-lg border bg-[var(--surface)] text-left ${
                      step.status === "failed" ? "border-[var(--danger)]" : "border-[var(--border)]"
                    }`}
                  >
                    <img src={`/api/screenshots/${step.screenshot_id}`} alt="" loading="lazy" className="h-32 w-full object-cover object-top" />
                    <span className="block truncate px-2.5 py-1.5 text-xs">
                      {step.step_number}. {stepName(step.action)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ))}

        {tab === "summary" && (
          <Panel className="space-y-4 p-4">
            <p className="text-sm">{run.summary || "The summary is written when the run finishes."}</p>
            {metrics && (
              <dl className="grid grid-cols-2 gap-3 border-t border-[var(--border)] pt-3 sm:grid-cols-5">
                {facts
                  .filter(([, value]) => value !== undefined)
                  .map(([label, value, unit]) => (
                    <div key={label}>
                      <dt className="text-xs text-[var(--text-subtle)]">{label}</dt>
                      <dd className=" text-sm font-semibold">{value}{unit}</dd>
                    </div>
                  ))}
              </dl>
            )}
          </Panel>
        )}
      </div>
    </div>
  );
}
