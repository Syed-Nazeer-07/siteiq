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

const TILES = [
  { name: "Links", body: "Pages your visitors click that lead nowhere." },
  { name: "Speed", body: "How long your page takes to answer." },
  { name: "Phones", body: "Layouts that break on small screens." },
  { name: "Security", body: "Missing protections browsers look for." },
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
        <header className="mx-auto flex h-20 max-w-7xl items-center justify-between gap-3 px-5 sm:px-10">
          <Link href="/" aria-label="SiteIQ home">
            <SiteIQLogo size={30} />
          </Link>
          <nav className="hidden gap-8 text-sm font-bold md:flex" aria-label="Main navigation">
            <a href="#checks" className="hover:underline">What it checks</a>
            <a href="#how" className="hover:underline">How it works</a>
            <a href="#faq" className="hover:underline">FAQ</a>
          </nav>
          <div className="flex items-center gap-2 sm:gap-4">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Use light theme" : "Use dark theme"}
              className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-[var(--band-raised)]"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {!isAuthenticated && (
              <Link href="/auth" className="hidden text-sm font-bold hover:underline sm:block">
                Sign in
              </Link>
            )}
            <Link
              href={primaryHref}
              className="inline-flex h-11 items-center rounded-full bg-white px-5 text-sm font-bold text-[#0b0b0c] hover:bg-[#e9e9ed]"
            >
              {isAuthenticated ? "Open workspace" : "Create account"}
            </Link>
          </div>
        </header>

        <main id="check" className="mx-auto max-w-7xl px-5 pb-16 pt-10 sm:px-10 sm:pt-16">
          <h1 className="text-[clamp(3.25rem,10vw,9rem)] font-medium leading-[0.95] tracking-[-0.065em]">
            Find what’s broken.
          </h1>
          <p className="mb-8 mt-7 max-w-xl text-lg text-[var(--on-band-muted)]">
            Paste your address. SiteIQ reports broken links, slow responses, missing basics and security gaps in plain
            words.
          </p>
          <QuickCheck isAuthenticated={isAuthenticated} />
        </main>
      </div>

      <section id="checks" className="mx-auto max-w-7xl px-5 py-24 sm:px-10">
        <h2 className="max-w-4xl text-4xl font-medium sm:text-6xl">One address, the whole picture</h2>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {TILES.map((tile, i) => (
            <div
              key={tile.name}
              className={`flex min-h-56 flex-col justify-end rounded-[2rem] p-7 ${
                i === 0 ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface)]"
              }`}
            >
              <h3 className="text-3xl font-medium tracking-[-0.04em]">{tile.name}</h3>
              <p className={`mt-2 text-sm ${i === 0 ? "opacity-70" : "text-[var(--text-muted)]"}`}>{tile.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 pb-24 sm:px-10">
        <h2 className="text-4xl font-medium sm:text-5xl">What you get with each</h2>
        <div className="mt-6 overflow-x-auto rounded-[2rem] bg-[var(--surface)] p-2 sm:p-4">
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

      <section id="how" className="mx-auto max-w-7xl px-5 pb-24 sm:px-10">
        <h2 className="text-4xl font-medium sm:text-5xl">How a full test works</h2>
        <ol className="mt-10 grid gap-4 md:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title} className="rounded-[2rem] bg-[var(--surface)] p-7">
              <span className="mb-10 flex h-12 w-9 items-center justify-center rounded-full bg-[var(--accent)] text-sm font-bold text-[var(--on-accent)]">
                {i + 1}
              </span>
              <h3 className="text-2xl font-bold tracking-[-0.03em]">{step.title}</h3>
              <p className="mt-2 text-[var(--text-muted)]">{step.body}</p>
            </li>
          ))}
        </ol>
        <Link
          href={primaryHref}
          className="mt-10 inline-flex h-13 items-center rounded-full bg-[var(--accent)] px-8 font-semibold text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
        >
          {isAuthenticated ? "Open workspace" : "Create a free account"}
        </Link>
      </section>

      <section id="faq" className="mx-auto max-w-3xl px-5 pb-24">
        <h2 className="text-4xl font-medium sm:text-5xl">Questions</h2>
        <div className="mt-4 divide-y divide-[var(--border)]">
          {FAQ.map((item) => (
            <details key={item.q} className="py-4">
              <summary className="font-bold">{item.q}</summary>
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
