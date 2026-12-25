"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Loader2, XCircle } from "lucide-react";
import type { CheckItem, QuickCheckResult } from "@/lib/quick-check";

const STATUS = {
  fail: { icon: XCircle, label: "Problem", className: "text-[var(--danger)]" },
  warn: { icon: AlertTriangle, label: "Could be better", className: "text-[var(--warning)]" },
  pass: { icon: CheckCircle2, label: "Fine", className: "text-[var(--success)]" },
} as const;

// Bar heights in percent. The shape is decoration until a result colours it.
const IDLE = [34, 52, 41, 70, 58, 88, 64, 100, 76, 60, 82, 46, 55];
const BAR = { pass: "#ffffff", warn: "#f2b134", fail: "#ff6b5e" } as const;

const ORDER: Record<CheckItem["status"], number> = { fail: 0, warn: 1, pass: 2 };
const EXAMPLES = ["example.com", "wikipedia.org", "github.com"];

export function QuickCheck({ isAuthenticated }: { isAuthenticated: boolean }) {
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

  const count = (status: CheckItem["status"]) => result?.items.filter((i) => i.status === status).length ?? 0;

  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(url);
        }}
        className="flex max-w-3xl flex-col gap-2 rounded-[2rem] bg-white p-2 sm:flex-row sm:rounded-full"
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
          className="h-13 w-full min-w-0 shrink-0 rounded-full sm:w-auto sm:flex-1 bg-transparent px-6 text-lg text-[#0b0b0c] placeholder:text-[#6b6b75] focus-visible:outline-[#0b0b0c]"
        />
        <button
          type="submit"
          disabled={busy}
          className="inline-flex h-13 items-center justify-center gap-2 rounded-full bg-[#0b0b0c] px-8 text-base font-bold text-white hover:bg-[#2b2b31] disabled:opacity-70"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {busy ? "Checking" : "Check site"}
        </button>
      </form>

      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[var(--on-band-muted)]">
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
            className="underline decoration-white/40 underline-offset-4 hover:text-[var(--on-band)]"
          >
            {example}
          </button>
        ))}
      </p>

      <div aria-hidden="true" className="mt-12 flex h-32 items-end gap-1.5 sm:h-44 sm:gap-3">
        {IDLE.map((height, i) => {
          const item = result && [...result.items].sort((a, b) => ORDER[a.status] - ORDER[b.status])[i];
          return (
            <span
              key={i}
              className="flex-1 origin-bottom rounded-full"
              style={{
                height: `${height}%`,
                background: item ? BAR[item.status] : "linear-gradient(#ffffff, #ffffff1f)",
                animation: busy ? `scan 1s ease-in-out ${i * 0.08}s infinite` : undefined,
              }}
            />
          );
        })}
      </div>

      <div aria-live="polite">
        {busy && (
          <p className="mt-6 text-[var(--on-band)]">Loading the page and opening its links. This takes a few seconds.</p>
        )}
        {error && (
          <p role="alert" className="mt-6 max-w-2xl rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-[var(--danger)]">
            {error}
          </p>
        )}
        {result && (
          <section className="mt-10 max-w-4xl rounded-[2rem] bg-[var(--surface)] p-5 text-[var(--text)] sm:p-7">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border)] pb-5">
              <div className="min-w-0">
                <h2 className="break-all text-xl font-bold">{result.url}</h2>
                <p className="mt-1 text-sm text-[var(--text-muted)]">
                  {count("fail")} problems, {count("warn")} to improve, {count("pass")} fine
                </p>
              </div>
              <p className="font-[family-name:var(--font-display-face)] text-5xl font-bold">
                {result.score}
                <span className="text-lg font-medium text-[var(--text-subtle)]"> out of 100</span>
              </p>
            </div>
            <ul className="divide-y divide-[var(--border)]">
              {[...result.items]
                .sort((a, b) => ORDER[a.status] - ORDER[b.status])
                .map((item) => {
                  const { icon: Icon, label, className } = STATUS[item.status];
                  return (
                    <li key={item.id} className="flex gap-3 py-3.5">
                      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${className}`} aria-label={label} />
                      <div className="min-w-0">
                        <p className="font-semibold">{item.title}</p>
                        <p className="break-words text-sm text-[var(--text-muted)]">{item.detail}</p>
                      </div>
                    </li>
                  );
                })}
            </ul>
            <div className="mt-4 rounded-3xl bg-[var(--bg)] p-5">
              <p className="text-sm text-[var(--text-muted)]">
                This read one page without running its scripts. A full test opens the site in a real browser, follows
                pages, catches script errors, and checks phone and tablet layouts.
              </p>
              <Link
                href={isAuthenticated ? "/app/testing" : "/auth?mode=signup"}
                className="mt-3 inline-flex h-10 items-center rounded-full bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
              >
                {isAuthenticated ? "Run a full test" : "Create an account for full tests"}
              </Link>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
