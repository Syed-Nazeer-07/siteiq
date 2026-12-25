"use client";

import React from "react";
import Link from "next/link";
import { Moon, Sun } from "lucide-react";
import { SiteIQLogo } from "@/components/siteiq-logo";
import { useTheme } from "@/components/theme-provider";
import { QuickCheck } from "./quick-check";

const COMPARISON = {
  columns: ["Free check", "Full browser test", "Monitoring"],
  rows: [
    ["Page loads and response time", true, true, true],
    ["Security headers, page title and description", true, false, false],
    ["Broken links", "12 sampled", true, false],
    ["JavaScript errors and failed requests", false, true, false],
    ["Phone and tablet layout problems", false, true, false],
    ["Screenshots of every step", false, true, false],
    ["Alerts when something changes", false, false, true],
    ["Needs an account", false, true, true],
  ] as Array<[string, boolean | string, boolean | string, boolean | string]>,
};

const STEPS = [
  { title: "Add your website", body: "Give it a name and address, and confirm you are allowed to test it." },
  {
    title: "Run a test",
    body: 'Choose a full audit, or describe a journey in plain words such as "open pricing and click sign up".',
  },
  { title: "Fix and re-run", body: "Each finding names the page and shows a screenshot. Compare runs to see what changed." },
];

const FAQ = [
  {
    q: "Is it really free?",
    a: "Yes. There is no payment step anywhere in SiteIQ. Full tests have a monthly limit per workspace so the free hosting stays available.",
  },
  {
    q: "What can I test?",
    a: "The free check reads a single public page, the way any visitor would. Full tests, form checks and sign-in tests are for websites you own or have permission to test.",
  },
  {
    q: "Can it reach private networks?",
    a: "No. Addresses are checked when the connection is made, including after redirects, and private or internal ones are refused.",
  },
  {
    q: "Does it use AI?",
    a: "The findings come from what the browser actually observed. An AI provider can optionally be connected to write summaries, and everything works without one.",
  },
];

const Cell = ({ value }: { value: boolean | string }) =>
  value === true ? (
    <span className="font-semibold text-[var(--success)]">Yes</span>
  ) : value === false ? (
    <span className="text-[var(--text-subtle)]">No</span>
  ) : (
    <span>{value}</span>
  );

export function LandingPage({ isAuthenticated }: { isAuthenticated: boolean }) {
  const { theme, toggleTheme } = useTheme();
  const primaryHref = isAuthenticated ? "/app" : "/auth?mode=signup";

  return (
    <div className="min-h-screen">
      <div className="bg-[var(--band)] text-[var(--on-band)]">
        <header className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-5">
          <Link href="/" aria-label="SiteIQ home">
            <SiteIQLogo />
          </Link>
          <div className="flex items-center gap-2 sm:gap-4">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Use light theme" : "Use dark theme"}
              className="flex h-10 w-10 items-center justify-center rounded-[10px] hover:bg-[var(--band-raised)]"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {!isAuthenticated && (
              <Link href="/auth" className="text-sm font-semibold hover:underline">
                Sign in
              </Link>
            )}
            <Link
              href={primaryHref}
              className="inline-flex h-10 items-center rounded-[10px] border border-[var(--on-band-muted)] px-4 text-sm font-semibold hover:bg-[var(--band-raised)]"
            >
              {isAuthenticated ? "Open workspace" : "Create account"}
            </Link>
          </div>
        </header>

        <main id="check" className="mx-auto max-w-6xl px-5 pb-20 pt-12 sm:pt-20">
          <h1 className="max-w-3xl text-4xl font-extrabold leading-[1.04] sm:text-6xl">
            Find what is broken on your website before your visitors do.
          </h1>
          <p className="mb-9 mt-5 max-w-xl text-lg text-[var(--on-band-muted)]">
            Paste an address to get a plain-language report on broken links, slow responses, missing basics and
            security gaps.
          </p>
          <QuickCheck isAuthenticated={isAuthenticated} />
        </main>
      </div>

      <section className="mx-auto max-w-6xl px-5 py-16">
        <h2 className="text-3xl font-bold">What you get with each</h2>
        <div className="mt-6 overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
          <table className="w-full min-w-[30rem] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-strong)]">
                <th className="p-3 sm:p-4">
                  <span className="sr-only">Feature</span>
                </th>
                {COMPARISON.columns.map((column) => (
                  <th key={column} scope="col" className="p-3 sm:p-4 font-bold">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {COMPARISON.rows.map(([name, ...cells]) => (
                <tr key={name}>
                  <th scope="row" className="p-3 sm:p-4 font-medium">
                    {name}
                  </th>
                  {cells.map((cell, i) => (
                    <td key={i} className="p-3 sm:p-4">
                      <Cell value={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 pb-16">
        <h2 className="text-3xl font-bold">How a full test works</h2>
        <ol className="mt-6 grid gap-8 md:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title} className="border-t-4 border-[var(--signal)] pt-4">
              <h3 className="text-lg font-bold">
                {i + 1}. {step.title}
              </h3>
              <p className="mt-2 text-[var(--text-muted)]">{step.body}</p>
            </li>
          ))}
        </ol>
        <Link
          href={primaryHref}
          className="mt-10 inline-flex h-12 items-center rounded-[10px] bg-[var(--accent)] px-6 font-semibold text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
        >
          {isAuthenticated ? "Open workspace" : "Create a free account"}
        </Link>
      </section>

      <section className="mx-auto max-w-3xl px-5 pb-20">
        <h2 className="text-3xl font-bold">Questions</h2>
        <div className="mt-4 divide-y divide-[var(--border)]">
          {FAQ.map((item) => (
            <details key={item.q} className="py-4">
              <summary className="font-semibold">{item.q}</summary>
              <p className="mt-2 text-[var(--text-muted)]">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <footer className="border-t border-[var(--border)] px-5 py-8 text-center text-sm text-[var(--text-muted)]">
        SiteIQ. Test only websites you are allowed to test.
      </footer>
    </div>
  );
}
