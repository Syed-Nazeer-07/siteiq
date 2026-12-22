"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Clock, Lock, Pause, Play, Radio, Square, Terminal } from "lucide-react";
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
      <div className="rounded-md border border-red-500/30 bg-[var(--danger-soft)] p-4 text-sm text-[var(--danger)]">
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
            <h1 className="text-xl font-semibold tracking-tight">Live Execution Monitor</h1>
            <StatusBadge status={run.status} />
            {run.health_score !== null && (
              <span className="rounded border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 font-mono text-xs font-semibold">
                {run.health_score}/100
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded border border-[var(--border)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
              <Clock className="h-3 w-3" />
              {mins}:{secs}
            </span>
          </div>
          <p className="mt-1 font-mono text-xs text-[var(--text-muted)]">
            {run.target_url} · Mode: {run.mode} · Provider: {run.provider} · Attempt{" "}
            {Math.max(1, run.attempt_count)}/{run.max_retries + 1} · Screenshot-based SSE monitoring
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

      {/* Current Action Banner */}
      <Panel className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
        <div className="flex items-center gap-2.5">
          {isActive ? (
            <Terminal className="h-4 w-4 text-[var(--accent)]" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
          )}
          <span className="font-medium">Current Action:</span>
          <span className="font-mono text-[var(--text-muted)]">{run.current_action}</span>
        </div>
        <div className="flex items-center gap-3 font-mono text-[11px] text-[var(--text-subtle)]">
          <span>
            {steps.length} step(s) · {findings.length} finding(s) · {screenshots.length} frame(s)
          </span>
          <button
            type="button"
            onClick={() => setAutoFollow((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 ${
              autoFollow
                ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                : "border-[var(--border)] text-[var(--text-muted)]"
            }`}
          >
            <Lock className="h-2.5 w-2.5" />
            {autoFollow ? "Auto-follow On" : "Manual Frame"}
          </button>
        </div>
      </Panel>

      {/* Main Split: Screenshot Viewport + Step Timeline */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Panel className="overflow-hidden lg:col-span-8">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-2.5 text-xs">
            <span className="font-mono text-[var(--text-muted)]">
              {selectedStep
                ? `Step ${selectedStep.step_number}: ${selectedStep.action} (${selectedStep.viewport_width}x${selectedStep.viewport_height})`
                : "Awaiting first Playwright screenshot"}
            </span>
            {selectedStep?.cursor_x !== null && selectedStep?.cursor_y !== null && selectedStep && (
              <span className="font-mono text-[11px] text-[var(--accent)]">
                Cursor target: ({selectedStep.cursor_x}, {selectedStep.cursor_y})
              </span>
            )}
          </div>

          <div className="relative flex min-h-[380px] items-center justify-center bg-[var(--bg-subtle)] p-3">
            {activeScreenshotId ? (
              <div className="relative inline-block max-w-full overflow-hidden rounded border border-[var(--border)]">
                <img
                  src={`/api/screenshots/${activeScreenshotId}`}
                  alt={selectedStep?.action ?? "Execution viewport"}
                  className="block max-h-[560px] w-auto object-contain"
                />
                {selectedStep?.cursor_x !== null &&
                  selectedStep?.cursor_y !== null &&
                  selectedStep && (
                    <div
                      className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
                      style={{
                        left: `${Math.min(
                          98,
                          Math.max(2, (selectedStep.cursor_x / selectedStep.viewport_width) * 100)
                        )}%`,
                        top: `${Math.min(
                          98,
                          Math.max(2, (selectedStep.cursor_y / selectedStep.viewport_height) * 100)
                        )}%`,
                      }}
                      title="Actual element bounding-box center"
                    >
                      <span className="relative flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-[var(--accent)]/90 text-[11px] font-bold text-white shadow">
                        +
                      </span>
                    </div>
                  )}
              </div>
            ) : (
              <EmptyState
                icon={<Radio className="h-5 w-5" />}
                title="Waiting for Playwright screenshot"
                description="Real viewport screenshots appear automatically as the background worker executes each step."
              />
            )}
          </div>
        </Panel>

        <Panel className="flex flex-col lg:col-span-4">
          <div className="border-b border-[var(--border)] px-4 py-2.5 text-xs font-semibold">
            Execution Timeline
          </div>
          <div className="max-h-[580px] divide-y divide-[var(--border)] overflow-y-auto">
            {steps.length === 0 ? (
              <div className="p-4 text-xs text-[var(--text-muted)]">
                Queued for execution. Waiting for worker pickup...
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
                      {String(step.step_number).padStart(2, "0")} · {step.action}
                    </span>
                    <StatusBadge status={step.status} />
                  </div>
                  <div className="mt-1 truncate text-xs text-[var(--text-muted)]">
                    {step.detail || step.target}
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-[var(--text-subtle)]">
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
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-subtle)]">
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
                className="overflow-hidden rounded-md border border-red-500/30 bg-[var(--bg-subtle)]"
              >
                <img
                  src={`/api/screenshots/${shot.id}`}
                  alt={shot.label}
                  className="h-36 w-full object-cover object-top"
                />
                <div className="px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-muted)]">
                  {shot.label}
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      <Panel>
        <div className="border-b border-[var(--border)] px-4 py-3 text-sm font-semibold">
          Findings ({findings.length})
        </div>
        {findings.length === 0 ? (
          <div className="p-4 text-xs text-[var(--text-muted)]">
            {isActive ? "Collecting findings..." : "No issues detected during this run."}
          </div>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {findings.map((f) => (
              <div key={f.id} className="space-y-1.5 px-4 py-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={f.severity} />
                  <span className="font-mono text-xs text-[var(--text-subtle)]">{f.category}</span>
                  <span className="text-sm font-medium">{f.title}</span>
                </div>
                <p className="text-xs text-[var(--text-muted)]">{f.description}</p>
                <div className="font-mono text-[11px] text-[var(--text-subtle)]">
                  URL: {f.page_url}
                  {f.selector ? ` · Selector: ${f.selector}` : ""}
                </div>
                {f.ai_fix && (
                  <div className="mt-1 rounded border border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-2 text-xs">
                    <span className="font-semibold">Suggested Remediation: </span>
                    <span className="text-[var(--text-muted)]">{f.ai_fix}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
