"use client";

import React from "react";
import Link from "next/link";
import { Moon, Sun } from "lucide-react";
import { SiteIQLogo } from "@/components/siteiq-logo";
import { useTheme } from "@/components/theme-provider";
import { CheckCards } from "./check-cards";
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
  const primary =
    "lift inline-flex h-11 items-center rounded-xl bg-[var(--accent)] px-5 text-sm font-bold text-[var(--on-accent)] hover:bg-[var(--accent-hover)]";

  return (
    <div className="min-h-screen overflow-x-clip">
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg)]/80 backdrop-blur-lg">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-5">
          <Link href="/" aria-label="SiteIQ home">
            <SiteIQLogo />
          </Link>
          <nav className="hidden gap-7 text-sm font-semibold text-[var(--text-muted)] md:flex" aria-label="Main">
            <a href="#checks" className="hover:text-[var(--accent)]">What it checks</a>
            <a href="#how" className="hover:text-[var(--accent)]">How it works</a>
            <a href="#faq" className="hover:text-[var(--accent)]">Questions</a>
          </nav>
          <div className="flex items-center gap-2 sm:gap-4">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Use light theme" : "Use dark theme"}
              className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-[var(--surface-muted)]"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {!isAuthenticated && (
              <Link href="/auth" className="hidden text-sm font-bold hover:text-[var(--accent)] sm:block">
                Sign in
              </Link>
            )}
            <Link href={primaryHref} className={primary}>
              {isAuthenticated ? "Open workspace" : "Create account"}
            </Link>
          </div>
        </div>
      </header>

      <div className="hero-field">
        <main id="check" className="mx-auto max-w-6xl px-5 pb-20 pt-14 lg:pt-20">
          <QuickCheck
            isAuthenticated={isAuthenticated}
            intro={
              <>
                <h1 className="enter text-4xl font-extrabold leading-[1.08] sm:text-6xl">
                  See what your visitors trip over
                </h1>
                <p
                  className="enter mt-5 max-w-lg text-lg text-[var(--text-muted)]"
                  style={{ ["--delay" as string]: "120ms" }}
                >
                  SiteIQ inspects your website and shows broken links, slow pages, layout problems and security gaps,
                  with what to do about each one.
                </p>
              </>
            }
          />
        </main>
      </div>

      <section id="checks" className="reveal mx-auto max-w-6xl scroll-mt-20 px-5 py-20">
        <h2 className="text-3xl font-extrabold sm:text-4xl">What gets inspected</h2>
        <CheckCards />
      </section>

      <section id="how" className="reveal mx-auto max-w-6xl scroll-mt-20 px-5 pb-20">
        <h2 className="text-3xl font-extrabold sm:text-4xl">From address to fix</h2>
        <ol className="mt-10 grid gap-8 md:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title} className="relative border-t-2 border-[var(--border-strong)] pt-8">
              <span className="absolute -top-5 flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent)] font-bold text-[var(--on-accent)]">
                {i + 1}
              </span>
              <h3 className="text-xl font-bold">{step.title}</h3>
              <p className="mt-2 text-[var(--text-muted)]">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="reveal mx-auto max-w-6xl px-5 pb-20">
        <h2 className="text-3xl font-extrabold sm:text-4xl">What you get with each</h2>
        <div className="mt-8 overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
          <table className="w-full min-w-[30rem] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-strong)] bg-[var(--bg-subtle)]">
                <th className="p-3 sm:p-4">
                  <span className="sr-only">Feature</span>
                </th>
                {COMPARISON.columns.map((column) => (
                  <th key={column} scope="col" className="p-3 font-bold sm:p-4">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {COMPARISON.rows.map(([name, ...cells]) => (
                <tr key={name} className="transition-colors hover:bg-[var(--bg-subtle)]">
                  <th scope="row" className="p-3 font-semibold sm:p-4">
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

      <section id="faq" className="reveal mx-auto max-w-3xl scroll-mt-20 px-5 pb-20">
        <h2 className="text-3xl font-extrabold sm:text-4xl">Questions</h2>
        <div className="mt-6 space-y-3">
          {FAQ.map((item) => (
            <details key={item.q} className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-5 py-4 open:border-[var(--accent)]">
              <summary className="font-bold">{item.q}</summary>
              <p className="enter mt-2 text-[var(--text-muted)]">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="reveal mx-auto max-w-6xl px-5 pb-20">
        <div className="flex flex-col items-start justify-between gap-6 rounded-3xl bg-[var(--band)] p-8 text-[var(--on-band)] sm:p-12 md:flex-row md:items-center">
          <h2 className="max-w-md text-3xl font-extrabold sm:text-4xl">Fix it before someone else finds it</h2>
          <Link
            href={primaryHref}
            className="lift inline-flex h-12 items-center rounded-xl bg-white px-7 font-bold text-[#11132d]"
          >
            {isAuthenticated ? "Open workspace" : "Create a free account"}
          </Link>
        </div>
      </section>

      <footer className="border-t border-[var(--border)] px-5 py-8 text-center text-sm text-[var(--text-muted)]">
        SiteIQ. Test only websites you are allowed to test.
      </footer>
    </div>
  );
}
