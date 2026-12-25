"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Globe,
  Lock,
  Pause,
  Play,
  Radio,
  Square,
  Terminal,
} from "lucide-react";
import { Button, EmptyState, Panel, StatusBadge } from "@/components/ui/primitives";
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

const STEP_NAMES: Record<string, string> = {
  navigate: "Open page",
  audit_links: "Check links and images",
  audit_accessibility: "Check accessibility",
  audit_responsive: "Check screen sizes",
};

const stepName = (action: string) =>
  STEP_NAMES[action] ?? action.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

const SEVERITY_ORDER = ["critical", "high", "medium", "low", "info"];

/** The same problem on several pages is one thing to fix, so show it once. */
function FindingsList({ findings, isActive }: { findings: FindingRecord[]; isActive: boolean }) {
  const groups = new Map<string, FindingRecord[]>();
  for (const f of findings) {
    const key = `${f.title}|${f.description}`;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  const rank = (f: FindingRecord) => SEVERITY_ORDER.indexOf(f.severity);
  const sorted = [...groups.values()].sort((a, b) => rank(a[0]!) - rank(b[0]!));

  return (
    <Panel>
      <h2 className="border-b border-[var(--border)] px-4 py-3 text-lg font-bold">
        {sorted.length === 1 ? "1 issue to fix" : `${sorted.length} issues to fix`}
      </h2>
      {sorted.length === 0 ? (
        <p className="p-4 text-sm text-[var(--text-muted)]">
          {isActive ? "Issues are listed here when the run finishes." : "No issues found in this run."}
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
                  <p className="rounded-[10px] bg-[var(--bg-subtle)] px-3 py-2 text-sm">
                    <span className="font-semibold">How to fix: </span>
                    {first.ai_fix}
                  </p>
                )}
                <details className="text-sm text-[var(--text-subtle)]">
                  <summary>{pages.length === 1 ? "On 1 page" : `On ${pages.length} pages`}</summary>
                  <ul className="mt-1 space-y-0.5 break-all font-mono text-xs">
                    {pages.map((page) => (
                      <li key={page}>{page}</li>
                    ))}
                  </ul>
                  {first.selector && <p className="mt-1 break-all font-mono text-xs">Element: {first.selector}</p>}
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
  const [autoFollow, setAutoFollow] = useState(true);
  const [controlPending, setControlPending] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let closed = false;

    if (!initialData) {
      fetch(`/api/runs/${runId}`)
        .then(async (res) => {
          if (!res.ok) throw new Error("Could not load test run.");
          return (await res.json()) as StreamPayload;
        })
        .then((json) => {
          if (!closed) setData(json);
        })
        .catch((e) => {
          if (!closed) setError(e instanceof Error ? e.message : "Network error loading test run.");
        });
    }

    const es = new EventSource(`/api/runs/${runId}/stream`);
    es.addEventListener("snapshot", (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as StreamPayload;
        if (!closed) {
          setData(parsed);
          setControlPending(null);
        }
      } catch {
        // Ignore malformed SSE JSON frame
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
  }, [runId, initialData]);

  useEffect(() => {
    if (!data?.run) return;
    const { started_at, completed_at, created_at } = data.run;
    const baseMs = new Date(started_at ?? created_at).getTime();
    if (completed_at) {
      const endMs = new Date(completed_at).getTime();
      const timer = setTimeout(
        () => setElapsedSeconds(Math.max(0, Math.round((endMs - baseMs) / 1000))),
        0
      );
      return () => clearTimeout(timer);
    }

    const update = () => {
      setElapsedSeconds(Math.max(0, Math.round((Date.now() - baseMs) / 1000)));
    };
    const init = setTimeout(update, 0);
    const interval = setInterval(update, 1000);
    return () => {
      clearTimeout(init);
      clearInterval(interval);
    };
  }, [data?.run]);

  const sendControl = async (signal: "pause" | "resume" | "stop") => {
    setControlPending(signal);
    await fetch(`/api/runs/${runId}/control`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ signal }),
    });
  };

  if (error) {
    return (
      <div className="rounded-[10px] border border-[var(--danger)]/30 bg-[var(--danger-soft)] p-4 text-sm text-[var(--danger)]">
        {error}
      </div>
    );
  }

  if (!data) {
    return <div className="h-64 rounded-lg border border-[var(--border)] bg-[var(--surface)]" />;
  }

  const { run, steps, findings, screenshots } = data;
  const isActive = run.status === "queued" || run.status === "running" || run.status === "paused";
  const latestWithScreenshot = [...steps].reverse().find((s) => s.screenshot_id);
  const selectedStep = autoFollow
    ? latestWithScreenshot ?? steps[steps.length - 1] ?? null
    : steps.find((s) => s.id === selectedStepId) ??
      latestWithScreenshot ??
      steps[steps.length - 1] ??
      null;

  const activeScreenshotId =
    selectedStep?.screenshot_id ?? screenshots[screenshots.length - 1]?.id ?? null;

  const stepsWithFrames = steps.filter((s) => Boolean(s.screenshot_id));
  const completedSteps = steps.filter(
    (s) => s.status === "passed" || s.status === "failed" || s.status === "skipped"
  ).length;
  const progressPct =
    steps.length === 0 ? 0 : Math.min(100, Math.round((completedSteps / steps.length) * 100));

  let parsedHost = run.target_url;
  let parsedPath = "/";
  let isHttps = run.target_url.startsWith("https://");
  try {
    const u = new URL(run.target_url);
    parsedHost = u.host;
    parsedPath = u.pathname + u.search;
    isHttps = u.protocol === "https:";
  } catch {
    // Keep raw target_url fallback
  }

  const handleTimelineKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (steps.length === 0) return;
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const curIdx = selectedStep ? steps.findIndex((s) => s.id === selectedStep.id) : -1;
    const nextIdx =
      e.key === "ArrowDown"
        ? Math.min(steps.length - 1, curIdx + 1)
        : Math.max(0, (curIdx === -1 ? steps.length : curIdx) - 1);
    const targetStep = steps[nextIdx];
    if (targetStep) {
      setAutoFollow(false);
      setSelectedStepId(targetStep.id);
    }
  };

  const failureScreenshots = screenshots.filter((s) => s.is_failure);
  const mins = String(Math.floor(elapsedSeconds / 60)).padStart(2, "0");
  const secs = String(elapsedSeconds % 60).padStart(2, "0");

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Radio className={`h-4 w-4 ${isActive ? "animate-pulse text-[var(--accent)]" : "text-[var(--text-subtle)]"}`} />
            <h1 className="text-3xl font-bold">Test run</h1>
            <StatusBadge status={run.status} />
            {run.health_score !== null && (
              <span className="rounded border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 font-mono text-xs font-semibold">
                {run.health_score}/100
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded border border-[var(--border)] px-2 py-0.5 font-mono text-xs text-[var(--text-muted)]">
              <Clock className="h-3 w-3" />
              {mins}:{secs}
            </span>
          </div>
          <p className="mt-1 font-mono text-xs text-[var(--text-muted)]">
            {run.target_url}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {run.status === "running" && (
            <Button
              size="sm"
              variant="secondary"
              disabled={controlPending !== null}
              onClick={() => sendControl("pause")}
            >
              <Pause className="h-3.5 w-3.5" />
              {controlPending === "pause" ? "Pausing..." : "Pause"}
            </Button>
          )}
          {run.status === "paused" && (
            <Button
              size="sm"
              disabled={controlPending !== null}
              onClick={() => sendControl("resume")}
            >
              <Play className="h-3.5 w-3.5" />
              {controlPending === "resume" ? "Resuming..." : "Resume"}
            </Button>
          )}
          {isActive && (
            <Button
              size="sm"
              variant="danger"
              disabled={controlPending !== null}
              onClick={() => sendControl("stop")}
            >
              <Square className="h-3.5 w-3.5" />
              {controlPending === "stop" ? "Stopping..." : "Stop"}
            </Button>
          )}
        </div>
      </div>

      {/* Current Action Banner & Progress Track */}
      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
          <div className="flex items-center gap-2.5">
            {isActive ? (
              <Terminal className="h-4 w-4 text-[var(--accent)]" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
            )}
            <span className="font-medium">Now:</span>
            <span className="font-mono text-[var(--text-muted)]">{run.current_action}</span>
          </div>
          <div className="flex items-center gap-3 font-mono text-xs text-[var(--text-subtle)]">
            <span>
              {steps.length} steps, {findings.length} issues, {screenshots.length} screenshots
            </span>
            <button
              type="button"
              onClick={() => setAutoFollow((v) => !v)}
              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 transition-colors ${
                autoFollow
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "border-[var(--border)] text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
              }`}
            >
              <Lock className="h-2.5 w-2.5" />
              {autoFollow ? "Auto-follow On" : "Manual Frame"}
            </button>
          </div>
        </div>
        <div className="h-0.5 w-full bg-[var(--surface-muted)]">
          <div
            className={`h-full transition-all duration-300 ${
              run.status === "failed" || run.status === "stopped"
                ? "bg-[var(--danger)]"
                : run.status === "completed"
                  ? "bg-[var(--success)]"
                  : "bg-[var(--accent)]"
            }`}
            style={{ width: `${isActive ? Math.max(8, progressPct) : 100}%` }}
          />
        </div>
      </Panel>

      {/* Main Split: Browser Viewport Frame + Step Timeline */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Panel className="min-w-0 overflow-hidden lg:col-span-8">
          {/* Minimalist Browser Address Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg-subtle)] px-4 py-2.5 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              <div className="inline-flex items-center gap-1.5 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs text-[var(--text)]">
                {isHttps ? (
                  <Lock className="h-3 w-3 shrink-0 text-[var(--success)]" />
                ) : (
                  <Globe className="h-3 w-3 shrink-0 text-[var(--text-subtle)]" />
                )}
                <span className="max-w-[220px] truncate sm:max-w-[340px]">
                  {parsedHost}
                  {parsedPath}
                </span>
              </div>
              <span className="hidden font-mono text-xs text-[var(--text-subtle)] sm:inline">
                {selectedStep
                  ? `${selectedStep.viewport_width}x${selectedStep.viewport_height}`
                  : "1440x900"}
              </span>
            </div>

            <div className="flex items-center gap-3 font-mono text-xs">
              {selectedStep && (
                <span className="text-[var(--text-muted)]">
                  Step {selectedStep.step_number} of {steps.length}: {stepName(selectedStep.action)}
                </span>
              )}
              {selectedStep?.cursor_x !== null &&
                selectedStep?.cursor_y !== null &&
                selectedStep && (
                  <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-[var(--accent)]">
                    ({selectedStep.cursor_x}, {selectedStep.cursor_y})
                  </span>
                )}
            </div>
          </div>

          <div className="relative flex min-h-[380px] items-center justify-center bg-[var(--bg-subtle)] p-3">
            {activeScreenshotId ? (
              <div className="relative inline-block max-w-full overflow-hidden rounded border border-[var(--border)] bg-[var(--surface)] shadow-xs">
                <img
                  src={`/api/screenshots/${activeScreenshotId}`}
                  alt={selectedStep ? `Screenshot: ${stepName(selectedStep.action)}` : "Screenshot of the tested page"}
                  className="block max-h-[540px] w-auto object-contain"
                />
                {selectedStep?.cursor_x !== null &&
                  selectedStep?.cursor_y !== null &&
                  selectedStep && (
                    <div
                      className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 transition-all duration-300 ease-out"
                      style={{
                        left: `${Math.min(
                          97,
                          Math.max(3, (selectedStep.cursor_x / selectedStep.viewport_width) * 100)
                        )}%`,
                        top: `${Math.min(
                          97,
                          Math.max(3, (selectedStep.cursor_y / selectedStep.viewport_height) * 100)
                        )}%`,
                      }}
                      title="Actual element bounding-box center"
                    >
                      {isActive && (
                        <span className="absolute -inset-1.5 animate-ping rounded-full bg-[var(--accent)]/35" />
                      )}
                      <span className="relative flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-[var(--accent)] text-xs font-bold text-[var(--on-accent)] shadow-md">
                        +
                      </span>
                      <span className="ml-2 mt-1 hidden whitespace-nowrap rounded border border-[var(--border)] bg-[var(--surface)]/95 px-1.5 py-0.5 font-mono text-xs font-medium text-[var(--text)] shadow-xs sm:inline-block">
                        {stepName(selectedStep.action)}
                      </span>
                    </div>
                  )}
              </div>
            ) : (
              <EmptyState
                icon={<Radio className="h-5 w-5" />}
                title="Waiting for Playwright screenshot"
                description="Screenshots appear here as each step runs."
              />
            )}
          </div>

          {stepsWithFrames.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto border-t border-[var(--border)] bg-[var(--surface)] px-3 py-2">
              <span className="shrink-0 font-mono text-xs uppercase text-[var(--text-subtle)]">
                Screenshots
              </span>
              {stepsWithFrames.map((s) => {
                const active = selectedStep?.id === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setAutoFollow(false);
                      setSelectedStepId(s.id);
                    }}
                    className={`group relative shrink-0 overflow-hidden rounded border transition-all ${
                      active
                        ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/25"
                        : "border-[var(--border)] opacity-75 hover:opacity-100"
                    }`}
                    title={`Step ${s.step_number}: ${stepName(s.action)}`}
                  >
                    <img
                      src={`/api/screenshots/${s.screenshot_id}`}
                      alt={`Step ${s.step_number}`}
                      className="h-10 w-16 object-cover object-top"
                    />
                    <span className="absolute bottom-0 right-0 bg-black/70 px-1 font-mono text-[9px] text-white">
                      {String(s.step_number).padStart(2, "0")}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </Panel>

        <Panel className="flex min-w-0 flex-col lg:col-span-4">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-2.5 text-xs font-semibold">
            <span>Steps</span>
            <span className="font-mono text-xs font-normal text-[var(--text-subtle)]">
              Use arrow keys
            </span>
          </div>
          <div
            tabIndex={0}
            onKeyDown={handleTimelineKeyDown}
            aria-label="Execution timeline steps"
            className="max-h-[620px] divide-y divide-[var(--border)] overflow-y-auto focus:outline-none"
          >
            {steps.length === 0 ? (
              <div className="p-4 text-xs text-[var(--text-muted)]">
                Starting the browser. The first step appears in a few seconds.
              </div>
            ) : (
              steps.map((step) => (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => {
                    setAutoFollow(false);
                    setSelectedStepId(step.id);
                  }}
                  className={`w-full px-4 py-3 text-left transition-colors hover:bg-[var(--bg-subtle)] ${
                    selectedStep?.id === step.id ? "bg-[var(--accent-soft)]" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-medium">
                      {step.step_number}. {stepName(step.action)}
                    </span>
                    <StatusBadge status={step.status} />
                  </div>
                  <div className="mt-1 truncate text-xs text-[var(--text-muted)]">
                    {step.detail || step.target}
                  </div>
                  <div className="mt-1 font-mono text-xs text-[var(--text-subtle)]">
                    {step.duration_ms}ms
                    {step.screenshot_id ? " · frame attached" : ""}
                  </div>
                </button>
              ))
            )}
          </div>
        </Panel>
      </div>

      {run.summary && (
        <Panel className="p-4">
          <div className="text-xs font-semibold r text-[var(--text-subtle)]">
            Run Summary & Evidence Analysis
          </div>
          <p className="mt-2 text-sm text-[var(--text)]">{run.summary}</p>
          {run.metrics_json && (
            <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[var(--border)] pt-3 font-mono text-xs sm:grid-cols-5">
              <div>Pages: {run.metrics_json.pagesCrawled ?? 0}</div>
              <div>Links: {run.metrics_json.linksChecked ?? 0}</div>
              <div>Broken: {run.metrics_json.brokenLinks ?? 0}</div>
              <div>JS Errors: {run.metrics_json.jsErrors ?? 0}</div>
              <div>Load: {run.metrics_json.loadEventMs ?? 0}ms</div>
            </div>
          )}
        </Panel>
      )}

      {failureScreenshots.length > 0 && (
        <Panel className="p-4">
          <h2 className="text-sm font-semibold">Failure Screenshots ({failureScreenshots.length})</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {failureScreenshots.map((shot) => (
              <div
                key={shot.id}
                className="overflow-hidden rounded-[10px] border border-[var(--danger)]/30 bg-[var(--bg-subtle)]"
              >
                <img
                  src={`/api/screenshots/${shot.id}`}
                  alt={shot.label}
                  className="h-36 w-full object-cover object-top"
                />
                <div className="px-2.5 py-1.5 font-mono text-xs text-[var(--text-muted)]">
                  {shot.label}
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      <FindingsList findings={findings} isActive={isActive} />
    </div>
  );
}
