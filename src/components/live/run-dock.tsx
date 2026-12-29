"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { AppLink } from "@/components/ui/app-link";
import { StatusBadge } from "@/components/ui/primitives";
import { isActiveRun, type DockRun } from "@/lib/runs";
import { useStoredFlag } from "@/lib/use-stored-flag";

const POLL_MS = 2000;

const readIds = (key: string): string[] => {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? "[]") as string[];
  } catch {
    return [];
  }
};
const writeIds = (key: string, ids: string[]) => sessionStorage.setItem(key, JSON.stringify(ids.slice(-10)));

const host = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

/** Keeps runs in view while you use the rest of the app. Closing it never stops a test. */
export function RunDock() {
  const pathname = usePathname();
  const [runs, setRuns] = useState<DockRun[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  const [minimized, setMinimized] = useStoredFlag("siteiq_dock_minimized");
  const inFlight = useRef(false);
  const router = useRouter();
  const lastSeen = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const tracked = readIds("siteiq_tracked_runs");
      const dismissed = readIds("siteiq_dismissed_runs");
      const res = await fetch(`/api/runs/active?ids=${tracked.join(",")}`);
      if (!res.ok) return;
      const { runs: next } = (await res.json()) as { runs: DockRun[] };
      // Remember what has been shown, so a finished run is still reported after a reload.
      const seen = next.filter((r) => isActiveRun(r.status)).map((r) => r.id);
      writeIds("siteiq_tracked_runs", [...new Set([...tracked, ...seen])]);
      setHidden(dismissed);
      setRuns(next);
      // A test started or moved on, so pages fetched earlier are out of date.
      const state = next.map((r) => `${r.id}:${r.status}`).sort().join();
      if (lastSeen.current !== null && lastSeen.current !== state) router.refresh();
      lastSeen.current = state;
    } catch {
      // Offline for a moment; the next poll tries again.
    } finally {
      inFlight.current = false;
    }
  }, [router]);

  useEffect(() => {
    const first = setTimeout(refresh, 0);
    return () => clearTimeout(first);
  }, [pathname, refresh]);

  const anyActive = runs.some((r) => isActiveRun(r.status));
  useEffect(() => {
    if (!anyActive) return;
    const every = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    return () => clearInterval(every);
  }, [anyActive, refresh]);

  const dismiss = (id: string) => {
    const next = [...new Set([...readIds("siteiq_dismissed_runs"), id])];
    writeIds("siteiq_dismissed_runs", next);
    setHidden(next);
  };

  // The run you are looking at needs no panel, and opening it counts as having seen its result.
  const shown = runs.filter((r) => !hidden.includes(r.id) && pathname !== `/app/live/${r.id}`);
  const running = shown.filter((r) => isActiveRun(r.status)).length;
  if (shown.length === 0) return null;

  const heading =
    running > 0
      ? `${running} ${running === 1 ? "test" : "tests"} running`
      : `${shown.length} ${shown.length === 1 ? "test" : "tests"} finished`;

  return (
    <aside
      aria-label="Tests in progress"
      className="fixed bottom-3 right-3 z-40 w-[min(22rem,calc(100vw-1.5rem))] rounded-lg border border-[var(--border-strong,var(--border))] bg-[var(--surface)] shadow-xl"
    >
      <button
        type="button"
        onClick={() => setMinimized(!minimized)}
        aria-expanded={!minimized}
        className="flex w-full items-center justify-between gap-2 bg-[var(--accent)] px-3 py-2 text-sm font-bold text-[var(--on-accent)]"
      >
        <span aria-live="polite">{heading}</span>
        {minimized ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>

      {!minimized && (
        <ul className="max-h-[65vh] divide-y divide-[var(--border)] overflow-y-auto">
          {shown.map((run) => {
            const active = isActiveRun(run.status);
            return (
              <li key={run.id} className="space-y-2 p-3">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-xs font-semibold">{host(run.url)}</span>
                  <StatusBadge status={run.outcome} />
                  <button
                    type="button"
                    onClick={() => dismiss(run.id)}
                    className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
                    aria-label={active ? "Close this panel. The test keeps running." : "Close"}
                    title={active ? "Close this panel. The test keeps running." : "Close"}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                {run.screenshotId && (
                  <AppLink href={`/app/live/${run.id}`} className="block border border-[var(--border)]">
                    <img
                      src={`/api/screenshots/${run.screenshotId}`}
                      alt={`Latest screenshot of ${host(run.url)}`}
                      className="max-h-40 w-full object-cover object-top"
                    />
                  </AppLink>
                )}
                <p className="truncate text-xs text-[var(--text-muted)]">{active ? run.action : `${run.issues} ${run.issues === 1 ? "issue" : "issues"} to fix`}</p>
                <AppLink href={`/app/live/${run.id}`} className="block text-sm font-bold text-[var(--accent)] hover:underline">
                  {active ? "Watch the test" : "See the results"}
                </AppLink>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
