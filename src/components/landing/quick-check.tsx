"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { CheckItem, QuickCheckResult } from "@/lib/quick-check";
import { EXAMPLE_RESULT } from "./example-result";

const ORDER: Record<CheckItem["status"], number> = { fail: 0, warn: 1, pass: 2 };
const EXAMPLES = ["example.com", "wikipedia.org", "github.com"];
const LABEL = { fail: "Problem", warn: "Could be better", pass: "Passed" } as const;
/** Shape as well as colour, so status never depends on colour alone. */
const MARK = {
  fail: "h-3 w-3 rounded-full bg-[var(--danger)]",
  warn: "h-2.5 w-2.5 rotate-45 bg-[#e3940a]",
  pass: "h-3 w-3 bg-[var(--text)]",
} as const;

const count = (items: CheckItem[], status: CheckItem["status"]) => items.filter((i) => i.status === status).length;

function summary(items: CheckItem[]): string {
  const parts = [`${count(items, "pass")} checks passed`];
  const fail = count(items, "fail");
  const warn = count(items, "warn");
  if (fail) parts.push(`${fail} ${fail === 1 ? "problem" : "problems"}`);
  if (warn) parts.push(`${warn} could be better`);
  return parts.length === 3 ? `${parts[0]}, ${parts[1]} and ${parts[2]}.` : `${parts.join(" and ")}.`;
}

/** Counts up to a new score when a result arrives. */
function useCountUp(target: number) {
  const [value, setValue] = useState(target);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setValue(target);
      return;
    }
    const started = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const t = Math.min(1, (now - started) / 700);
      setValue(Math.round(target * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return value;
}

/** Real elapsed time, because the check has no honest percentage to show. */
function Waiting({ host }: { host: string }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setSeconds((Date.now() - started) / 1000), 100);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="flex min-h-[26rem] flex-col justify-center px-6 py-10 sm:px-8" role="status">
      <p className="display text-6xl tabular-nums text-[var(--accent)]">{seconds.toFixed(1)}s</p>
      <p className="mt-3 break-all text-lg font-bold">Checking {host}</p>
      <p className="mt-1 text-[var(--text-muted)]">Reading the page, its headers and up to 12 of its links.</p>
      <div className="mt-8 h-1.5 overflow-hidden bg-[var(--surface-muted)]" aria-hidden="true">
        <div className="scan h-full w-1/3 bg-[var(--accent)]" />
      </div>
    </div>
  );
}

export function Sheet({ result, isExample }: { result: QuickCheckResult; isExample: boolean }) {
  const shown = useCountUp(result.score);
  const host = result.url.replace(/^https?:\/\//, "").replace(/\/$/, "");
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-7 gap-y-3 border-b border-[var(--border)] px-6 py-6 sm:px-8">
        <p className="display text-8xl leading-[0.85] tabular-nums text-[var(--accent)] sm:text-9xl">
          {shown}
          <span className="sr-only"> out of 100</span>
        </p>
        <div className="min-w-0 flex-1 basis-48">
          {isExample && <p className="text-sm text-[var(--text-subtle)]">Example result, out of 100</p>}
          <h2 className="text-xl font-extrabold [overflow-wrap:anywhere]">{host}</h2>
          <p className="text-[var(--text-muted)]">{summary(result.items)}</p>
          <p className="text-[var(--text-muted)]">First response in {result.ms} ms.</p>
        </div>
      </div>
      <ul key={result.url} className="grid gap-x-8 px-6 pb-4 pt-1 sm:grid-cols-2 sm:px-8">
        {[...result.items]
          .sort((a, b) => ORDER[a.status] - ORDER[b.status])
          .map((item, i) => (
            <li
              key={item.id}
              className={`border-b border-[var(--border)] ${isExample ? "" : "enter"}`}
              style={{ ["--delay" as string]: `${i * 45}ms` }}
            >
              <details className="group py-3" open={!isExample && item.status !== "pass"}>
                <summary className="flex list-none items-center gap-3 text-[0.95rem] [&::-webkit-details-marker]:hidden">
                  <span aria-hidden="true" className={`shrink-0 ${MARK[item.status]}`} />
                  <span className="sr-only">{LABEL[item.status]}: </span>
                  <span className={`flex-1 ${item.status === "pass" ? "font-medium" : "font-bold"}`}>{item.title}</span>
                  <span aria-hidden="true" className="text-[var(--text-subtle)] group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-1.5 break-words pl-6 text-sm text-[var(--text-muted)]">{item.detail}</p>
              </details>
            </li>
          ))}
      </ul>
    </div>
  );
}

export function QuickCheck({ isAuthenticated }: { isAuthenticated: boolean }) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<QuickCheckResult | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  // "/#check" links land with the field ready to type in.
  useEffect(() => {
    const focusFromHash = () => {
      // Supabase sends reset links to the site root if the reset page is not in its allowed list.
      if (/[#&](type=recovery|error_code=)/.test(window.location.hash)) {
        window.location.replace(`/auth?mode=reset${window.location.hash}`);
        return;
      }
      if (window.location.hash === "#check") input.current?.focus();
    };
    focusFromHash();
    window.addEventListener("hashchange", focusFromHash);
    return () => window.removeEventListener("hashchange", focusFromHash);
  }, []);

  const run = async (target: string) => {
    const host = target.trim();
    if (!host) {
      setError("Enter a website address, such as example.com.");
      input.current?.focus();
      return;
    }
    setBusy(host.replace(/^https?:\/\//, ""));
    setError(null);
    // On narrow screens the result sits below the form.
    if (window.innerWidth < 1024) panel.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    try {
      const res = await fetch("/api/quick-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: host }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "The check could not finish. Try again.");
      setResult(data as QuickCheckResult);
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : "The check could not finish. Try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
      <div id="check" className="enter scroll-mt-28" style={{ ["--delay" as string]: "300ms" }}>
        <p className="max-w-md text-xl leading-snug">
          SiteIQ tests your website in a real browser, checks on it on a schedule if you ask, and tells you what to fix.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(url);
          }}
          className="mt-8"
          noValidate
        >
          <label htmlFor="check-url" className="mb-2 block font-bold">
            Website address
          </label>
          <input
            ref={input}
            id="check-url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="yourwebsite.com"
            inputMode="url"
            autoCapitalize="none"
            autoComplete="url"
            spellCheck={false}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "check-error" : "check-limits"}
            className="h-16 w-full rounded-[3px] border-[2.5px] border-[var(--text)] bg-[var(--surface)] px-5 text-xl font-medium placeholder:text-[var(--text-subtle)] focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            disabled={Boolean(busy)}
            className="lift mt-2.5 h-16 w-full rounded-[3px] bg-[var(--accent)] text-lg font-bold text-[var(--on-accent)] hover:bg-[var(--accent-hover)] disabled:opacity-70"
          >
            {busy ? "Checking" : "Check my site"}
          </button>
        </form>
        {error && (
          <p id="check-error" role="alert" className="mt-3 bg-[var(--danger-soft)] px-4 py-3 text-[var(--danger)]">
            {error}
          </p>
        )}
        <p id="check-limits" className="mt-3 text-sm text-[var(--text-muted)]">
          Free and without an account. Reads one page, does not run its scripts, and samples up to 12 links.
        </p>
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--text-muted)]">
          Try
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              disabled={Boolean(busy)}
              onClick={() => {
                setUrl(example);
                void run(example);
              }}
              className="py-1 font-bold underline decoration-[var(--border-strong)] decoration-2 underline-offset-4 hover:text-[var(--accent)] hover:decoration-[var(--accent)]"
            >
              {example}
            </button>
          ))}
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border)] pt-6">
          <div>
            <p className="font-bold">Need clicks, forms and phone layouts?</p>
            <p className="text-sm text-[var(--text-muted)]">Full browser tests are free with an account.</p>
          </div>
          <Link
            href={isAuthenticated ? "/app/testing" : "/auth?mode=signup"}
            className="lift inline-flex h-11 items-center rounded-[3px] border-2 border-[var(--text)] px-5 font-bold hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            Run a full test
          </Link>
        </div>
      </div>

      <div
        ref={panel}
        aria-live="polite"
        className="enter min-w-0 scroll-mt-24 border border-t-8 border-[var(--border)] border-t-[var(--accent)] bg-[var(--surface)] shadow-[var(--shadow-lift)]"
        style={{ ["--delay" as string]: "420ms" }}
      >
        {busy ? (
          <Waiting host={busy} />
        ) : (
          <Sheet result={result ?? EXAMPLE_RESULT} isExample={!result} />
        )}
        {result && !busy && (
          <div className="flex flex-wrap items-center justify-between gap-4 bg-[var(--accent-soft)] px-6 py-5 sm:px-8">
            <p className="max-w-md text-sm">
              This read one page without running it. A full test opens it in a real browser, follows links, catches
              script errors and checks phone and tablet layouts.
            </p>
            <Link
              href={isAuthenticated ? "/app/testing" : "/auth?mode=signup"}
              className="lift inline-flex h-11 items-center rounded-[3px] bg-[var(--accent)] px-5 text-sm font-bold text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
            >
              {isAuthenticated ? "Run a full test" : "Create a free account"}
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
