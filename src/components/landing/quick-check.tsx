"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Loader2, XCircle } from "lucide-react";
import type { CheckItem, QuickCheckResult } from "@/lib/quick-check";
import { InspectDemo } from "./inspect-demo";

const STATUS = {
  fail: { icon: XCircle, label: "Problem", color: "text-[var(--danger)]", soft: "bg-[var(--danger-soft)]" },
  warn: { icon: AlertTriangle, label: "Could be better", color: "text-[var(--warning)]", soft: "bg-[var(--warning-soft)]" },
  pass: { icon: CheckCircle2, label: "Fine", color: "text-[var(--success)]", soft: "bg-[var(--success-soft)]" },
} as const;

const ORDER: Record<CheckItem["status"], number> = { fail: 0, warn: 1, pass: 2 };
const EXAMPLES = ["example.com", "wikipedia.org", "github.com"];
const PHASES = [
  "Loading the page",
  "Reading headings and descriptions",
  "Looking at security headers",
  "Opening your links",
];
const RING = 2 * Math.PI * 52;

/** Counts up to the score so the result feels like it was just measured. */
function useCountUp(target: number) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    let step = 0;
    const timer = setInterval(() => {
      step += 1;
      setValue(Math.round(target * (1 - Math.pow(1 - step / 30, 3))));
      if (step >= 30) clearInterval(timer);
    }, 30);
    return () => clearInterval(timer);
  }, [target]);
  return value;
}

function ScoreCard({ result }: { result: QuickCheckResult }) {
  const shown = useCountUp(result.score);
  const tone = result.score >= 85 ? "var(--success)" : result.score >= 60 ? "var(--warning)" : "var(--danger)";
  return (
    <div className="enter rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center shadow-[var(--shadow-lift)]">
      <div className="relative mx-auto h-44 w-44">
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true">
          <circle cx="60" cy="60" r="52" fill="none" stroke="var(--surface-muted)" strokeWidth="10" />
          <circle
            cx="60"
            cy="60"
            r="52"
            fill="none"
            stroke={tone}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={RING}
            className="score-ring"
            style={{ strokeDashoffset: RING * (1 - result.score / 100), ["--ring" as string]: RING }}
          />
        </svg>
        <p className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-5xl font-extrabold tabular-nums">{shown}</span>
          <span className="text-xs text-[var(--text-subtle)]">out of 100</span>
        </p>
      </div>
      <h2 className="mt-4 break-all text-lg font-bold">{result.url}</h2>
      <p className="mt-3 flex justify-center gap-2 text-sm font-semibold">
        {(["fail", "warn", "pass"] as const).map((status) => (
          <span key={status} className={`rounded-full px-3 py-1 ${STATUS[status].soft} ${STATUS[status].color}`}>
            {result.items.filter((i) => i.status === status).length}{" "}
            {status === "fail" && result.items.filter((i) => i.status === "fail").length !== 1
              ? "problems"
              : STATUS[status].label.toLowerCase()}
          </span>
        ))}
      </p>
    </div>
  );
}

export function QuickCheck({
  isAuthenticated,
  intro,
}: {
  isAuthenticated: boolean;
  intro: React.ReactNode;
}) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<QuickCheckResult | null>(null);

  const run = async (target: string) => {
    if (!target.trim()) {
      setError("Enter a website address, such as example.com.");
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/quick-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: target }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "The check could not finish. Try again.");
      setResult(data as QuickCheckResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The check could not finish. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="grid items-center gap-12 lg:grid-cols-[1.1fr_1fr]">
        <div className="min-w-0">
          {intro}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run(url);
            }}
            className="enter mt-8 flex flex-col gap-2 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] p-2 shadow-[var(--shadow-lift)] focus-within:border-[var(--accent)] sm:flex-row"
            style={{ ["--delay" as string]: "240ms" }}
            noValidate
          >
            <label htmlFor="check-url" className="sr-only">
              Website address
            </label>
            <input
              id="check-url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="yourwebsite.com"
              inputMode="url"
              autoCapitalize="none"
              autoComplete="url"
              spellCheck={false}
              className="h-12 w-full min-w-0 shrink-0 rounded-xl bg-transparent px-4 text-base text-[var(--text)] placeholder:text-[var(--text-subtle)] sm:w-auto sm:flex-1"
            />
            <button
              type="submit"
              disabled={busy}
              className="lift inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-7 font-bold text-[var(--on-accent)] hover:bg-[var(--accent-hover)] disabled:opacity-70"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {busy ? "Checking" : "Check my site"}
            </button>
          </form>
          <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-[var(--text-muted)]">
            <span>No account needed. Try</span>
            {EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                disabled={busy}
                onClick={() => {
                  setUrl(example);
                  void run(example);
                }}
                className="lift rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-semibold hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                {example}
              </button>
            ))}
          </p>
          {error && (
            <p role="alert" className="mt-4 rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-[var(--danger)]">
              {error}
            </p>
          )}
        </div>

        <div className="min-w-0" aria-live="polite">
          {result ? (
            <ScoreCard result={result} />
          ) : busy ? (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 shadow-[var(--shadow-lift)]">
              <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                <div className="loading-bar h-full w-1/3 rounded-full bg-[var(--accent)]" />
              </div>
              <ul className="mt-6 space-y-4">
                {PHASES.map((phase, i) => (
                  <li
                    key={phase}
                    className="enter flex items-center gap-3 font-semibold"
                    style={{ ["--delay" as string]: `${i * 700}ms` }}
                  >
                    <span className="pulse-dot h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
                    {phase}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <InspectDemo />
          )}
        </div>
      </div>

      {result && (
        <section className="mt-12" aria-label="Check results">
          <ul className="grid gap-3 md:grid-cols-2">
            {[...result.items]
              .sort((a, b) => ORDER[a.status] - ORDER[b.status])
              .map((item, i) => {
                const { icon: Icon, label, color, soft } = STATUS[item.status];
                return (
                  <li
                    key={item.id}
                    className="enter flex gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4"
                    style={{ ["--delay" as string]: `${i * 60}ms` }}
                  >
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${soft}`}>
                      <Icon className={`h-5 w-5 ${color}`} aria-label={label} />
                    </span>
                    <div className="min-w-0">
                      <p className="font-bold">{item.title}</p>
                      <p className="break-words text-sm text-[var(--text-muted)]">{item.detail}</p>
                    </div>
                  </li>
                );
              })}
          </ul>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[var(--accent-soft)] p-5">
            <p className="max-w-2xl text-sm">
              This read one page without running its scripts. A full test opens your site in a real browser, follows
              pages, catches script errors and checks phone and tablet layouts.
            </p>
            <Link
              href={isAuthenticated ? "/app/testing" : "/auth?mode=signup"}
              className="lift inline-flex h-11 items-center rounded-xl bg-[var(--accent)] px-5 text-sm font-bold text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
            >
              {isAuthenticated ? "Run a full test" : "Create an account for full tests"}
            </Link>
          </div>
        </section>
      )}
    </>
  );
}
