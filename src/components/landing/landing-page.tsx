"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Check,
  ChevronDown,
  Eye,
  FileText,
  GitCompare,
  Globe,
  Lock,
  Monitor,
  Moon,
  Play,
  Shield,
  Sun,
  Terminal,
} from "lucide-react";
import { SiteIQLogo } from "@/components/siteiq-logo";
import { useTheme } from "@/components/theme-provider";

const NAV_ITEMS = [
  { id: "testing", label: "Testing" },
  { id: "competitors", label: "Intelligence" },
  { id: "automation", label: "Automation" },
  { id: "monitoring", label: "Monitoring" },
  { id: "pricing", label: "Access" },
  { id: "faq", label: "FAQ" },
];

const FAQ_ITEMS = [
  {
    q: "How does SiteIQ execute automated tests without faking results?",
    a: "Every test run is dispatched to an isolated Playwright browser worker. SiteIQ captures real DOM state, console and uncaught JavaScript errors, HTTP network failures, Navigation Timing metrics, multi-viewport layout measurements, and viewport PNG screenshots on every step.",
  },
  {
    q: "Does SiteIQ stream live video or fake browser animations?",
    a: "No. Live Execution uses real Server-Sent Events (SSE) coupled with actual viewport PNG screenshots and element bounding-box cursor coordinates captured directly from Playwright as each step executes. If true video streaming is not active, the workspace explicitly labels the feed as screenshot-based execution monitoring.",
  },
  {
    q: "How do you prevent unauthorized testing and SSRF attacks?",
    a: "All target URLs and redirects undergo strict scheme validation, CIDR private/loopback/link-local IP blocking, cloud metadata endpoint blocking, and DNS resolution verification. Active form submission and credentialed login tests are restricted to websites where you confirm ownership.",
  },
  {
    q: "How does competitor monitoring handle dynamic noise like timestamps or rotating ads?",
    a: "Before comparing snapshots, SiteIQ normalizes extracted page text by stripping timestamps, relative time labels, session trace tokens, and ad banners. Only meaningful changes across pricing, features, navigation, positioning, announcements, and technology stack trigger alerts.",
  },
  {
    q: "Can SiteIQ run without paid AI or cloud subscriptions?",
    a: "Yes. SiteIQ runs out of the box with local SQLite (or Supabase Postgres), local artifact storage (or Supabase Storage), Playwright Chromium, and a built-in deterministic evidence analyzer. Optional Gemini, OpenAI-compatible, or Ollama LLM providers can be enabled at any time.",
  },
];

export function LandingPage({ isAuthenticated }: { isAuthenticated: boolean }) {
  const { theme, toggleTheme } = useTheme();
  const [activeSection, setActiveSection] = useState<string>("testing");
  const [previewTab, setPreviewTab] = useState<"audit" | "live" | "diff">("audit");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [selectedPromptIdx, setSelectedPromptIdx] = useState(0);

  const nlExamples = [
    {
      prompt:
        "Open my website, navigate to the pricing page, verify that the signup button works, and check whether the registration form validates invalid email addresses.",
      steps: [
        { action: "goto", target: "https://app.example.com", guard: "SSRF verified" },
        { action: "navigate_link", target: "pricing", guard: "Same-origin link" },
        { action: "click", target: "Sign Up", guard: "Non-destructive CTA" },
        { action: "check_email_validation", target: "not-an-email", guard: "Authorized domain" },
        { action: "screenshot", target: "Validation state", guard: "Saved to storage" },
      ],
    },
    {
      prompt:
        "Open my website, run accessibility audit, test responsive layout across mobile and tablet, and check broken links.",
      steps: [
        { action: "goto", target: "https://app.example.com", guard: "SSRF verified" },
        { action: "audit_accessibility", target: "WCAG DOM + contrast", guard: "Read-only inspection" },
        { action: "audit_responsive", target: "1440 / 768 / 390px", guard: "Overflow detection" },
        { action: "audit_links", target: "Same-origin crawl", guard: "HTTP status check" },
      ],
    },
  ];

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveSection(entry.target.id);
          }
        }
      },
      { rootMargin: "-35% 0px -55% 0px" }
    );
    for (const item of NAV_ITEMS) {
      const el = document.getElementById(item.id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {/* 1. Navigation */}
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="shrink-0">
            <SiteIQLogo />
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const active = activeSection === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  className={`relative rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "text-[var(--text)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-3 -bottom-[11px] h-[2px] bg-[var(--accent)] transition-all" />
                  )}
                </a>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
              aria-label="Toggle theme"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {isAuthenticated ? (
              <Link
                href="/app"
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                Open Workspace
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  href="/auth"
                  className="inline-flex h-8 items-center rounded-md px-3 text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                >
                  Sign In
                </Link>
                <Link
                  href="/auth?mode=signup"
                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                >
                  Get Started
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* 2. Hero Section */}
        <section className="relative overflow-hidden border-b border-[var(--border)]/60 bg-grid-subtle">
          <div className="mx-auto max-w-7xl px-4 pb-16 pt-16 sm:px-6 sm:pt-24">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-1 font-mono text-[11px] text-[var(--text-muted)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
              Playwright Browser Execution · Competitor Diffing · Persistent Monitoring
            </div>
            <h1 className="mt-6 text-4xl font-semibold tracking-tight text-[var(--text)] sm:text-5xl lg:text-[54px] lg:leading-[1.08]">
              Know what breaks. Know what changes. Stay ahead.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-[var(--text-muted)] sm:text-lg">
              SiteIQ continuously tests your website, monitors your competitors and transforms real
              web activity into actionable intelligence.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href={isAuthenticated ? "/app" : "/auth?mode=signup"}
                className="inline-flex h-10 items-center gap-2 rounded-md bg-[var(--accent)] px-5 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                {isAuthenticated ? "Go to Dashboard" : "Launch Workspace"}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#how-it-works"
                className="inline-flex h-10 items-center rounded-md border border-[var(--border)] bg-[var(--surface)] px-5 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-muted)]"
              >
                See Architecture
              </a>
            </div>
          </div>

          {/* 3. Realistic Product Interface Preview */}
          <div className="mt-14 rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-[var(--text-subtle)]">
                  INTERFACE PREVIEW
                </span>
                <span className="text-[var(--border-strong)]">/</span>
                <div className="flex gap-1">
                  {(
                    [
                      { key: "audit", label: "QA Findings" },
                      { key: "live", label: "Screenshot Stream" },
                      { key: "diff", label: "Competitor Diff" },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setPreviewTab(t.key)}
                      className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                        previewTab === t.key
                          ? "bg-[var(--surface-muted)] text-[var(--text)]"
                          : "text-[var(--text-muted)] hover:text-[var(--text)]"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
              <span className="font-mono text-[11px] text-[var(--text-subtle)]">
                Isolated Worker · Playwright Chromium
              </span>
            </div>

            {previewTab === "audit" && (
              <div className="grid gap-0 md:grid-cols-12">
                <div className="border-b border-[var(--border)] p-5 md:col-span-4 md:border-b-0 md:border-r">
                  <div className="text-xs font-medium text-[var(--text-muted)]">
                    Automated Run Summary
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="text-3xl font-semibold tabular-nums">78</span>
                    <span className="font-mono text-xs text-[var(--text-subtle)]">/ 100 Health</span>
                  </div>
                  <div className="mt-4 space-y-2 border-t border-[var(--border)] pt-4 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[var(--text-muted)]">Pages Crawled</span>
                      <span className="font-mono">5</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--text-muted)]">Links Verified</span>
                      <span className="font-mono">42</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--text-muted)]">Viewports Checked</span>
                      <span className="font-mono">1440 / 768 / 390px</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--text-muted)]">Load Time</span>
                      <span className="font-mono">640ms</span>
                    </div>
                  </div>
                </div>
                <div className="divide-y divide-[var(--border)] md:col-span-8">
                  {[
                    {
                      sev: "CRITICAL",
                      cat: "network_error",
                      title: "HTTP 500 on API request /api/billing-preview",
                      evidence: "Captured via Playwright network listener + HAR trace",
                    },
                    {
                      sev: "HIGH",
                      cat: "broken_link",
                      title: "Broken link (404): /docs/legacy-sdk",
                      evidence: "Detected from <a href='/docs/legacy-sdk'> on /pricing",
                    },
                    {
                      sev: "HIGH",
                      cat: "responsive",
                      title: "Horizontal overflow on Mobile (390px)",
                      evidence: "scrollWidth 462px > innerWidth 390px (+72px overflow)",
                    },
                    {
                      sev: "MEDIUM",
                      cat: "accessibility",
                      title: "WCAG contrast & unlabeled form input detected",
                      evidence: "Contrast ratio 3.1:1 below 4.5:1 AA threshold",
                    },
                  ].map((item) => (
                    <div key={item.title} className="flex items-start justify-between gap-4 px-5 py-3.5">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="rounded border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[10px] font-medium">
                            {item.sev}
                          </span>
                          <span className="font-mono text-[11px] text-[var(--text-subtle)]">
                            {item.cat}
                          </span>
                        </div>
                        <div className="mt-1 text-sm font-medium">{item.title}</div>
                        <div className="mt-0.5 text-xs text-[var(--text-muted)]">{item.evidence}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {previewTab === "live" && (
              <div className="grid gap-0 md:grid-cols-12">
                <div className="border-b border-[var(--border)] p-5 md:col-span-7 md:border-b-0 md:border-r">
                  <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                    <span className="font-mono">LIVE SCREENSHOT EXECUTION STREAM (SSE)</span>
                    <span className="font-mono text-[var(--accent)]">Step 3 / 5 · Running</span>
                  </div>
                  <div className="relative mt-3 flex h-56 flex-col justify-between rounded-md border border-[var(--border)] bg-[var(--bg-subtle)] p-4">
                    <div className="flex items-center justify-between border-b border-[var(--border)] pb-2 text-xs text-[var(--text-subtle)]">
                      <span className="font-mono">https://target.example/pricing</span>
                      <span className="font-mono">1440 x 900</span>
                    </div>
                    <div className="my-auto grid grid-cols-3 gap-3">
                      <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3">
                        <div className="h-2 w-12 rounded bg-[var(--border-strong)]" />
                        <div className="mt-2 h-4 w-10 rounded bg-[var(--surface-muted)]" />
                      </div>
                      <div className="relative rounded border border-[var(--accent)] bg-[var(--surface)] p-3">
                        <div className="h-2 w-14 rounded bg-[var(--accent)]/40" />
                        <div className="mt-2 h-4 w-12 rounded bg-[var(--accent-soft)]" />
                        <span className="absolute -bottom-2 -right-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent)] text-[10px] text-white shadow">
                          +
                        </span>
                      </div>
                      <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3">
                        <div className="h-2 w-12 rounded bg-[var(--border-strong)]" />
                        <div className="mt-2 h-4 w-10 rounded bg-[var(--surface-muted)]" />
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                      <span>Cursor target bounding box: (742, 412)</span>
                      <span className="font-mono">Controls: Pause / Resume / Stop</span>
                    </div>
                  </div>
                </div>
                <div className="divide-y divide-[var(--border)] md:col-span-5">
                  {[
                    ["01", "goto", "Loaded /", "PASSED · 214ms"],
                    ["02", "navigate_link", "Navigated to /pricing", "PASSED · 145ms"],
                    ["03", "click", "Verify Sign Up CTA", "RUNNING"],
                    ["04", "check_email_validation", "Test invalid email rejection", "PENDING"],
                  ].map(([num, act, desc, st]) => (
                    <div key={num} className="flex items-center justify-between px-4 py-3 text-xs">
                      <div>
                        <span className="font-mono text-[var(--text-subtle)]">{num}</span>{" "}
                        <span className="font-mono font-medium">{act}</span>
                        <div className="text-[var(--text-muted)]">{desc}</div>
                      </div>
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">{st}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {previewTab === "diff" && (
              <div className="grid gap-0 md:grid-cols-2">
                <div className="border-b border-[var(--border)] p-5 md:border-b-0 md:border-r">
                  <div className="font-mono text-[11px] text-[var(--text-subtle)]">
                    BEFORE SNAPSHOT · NORMALIZED
                  </div>
                  <div className="mt-3 space-y-2 font-mono text-xs">
                    <div className="rounded bg-[var(--danger-soft)] px-2.5 py-1.5 text-[var(--danger)]">
                      - Pro Plan: $79/mo · 5 seats included
                    </div>
                    <div className="rounded bg-[var(--surface-muted)] px-2.5 py-1.5 text-[var(--text-muted)]">
                      Nav: Features · Pricing · Docs
                    </div>
                    <div className="rounded bg-[var(--surface-muted)] px-2.5 py-1.5 text-[var(--text-subtle)]">
                      [Noise filtered: 4 dynamic timestamps & ad slots ignored]
                    </div>
                  </div>
                </div>
                <div className="p-5">
                  <div className="font-mono text-[11px] text-[var(--text-subtle)]">
                    AFTER SNAPSHOT · CLASSIFIED CHANGES
                  </div>
                  <div className="mt-3 space-y-2 font-mono text-xs">
                    <div className="rounded bg-[var(--success-soft)] px-2.5 py-1.5 text-[var(--success)]">
                      + Pro Plan: $99/mo · AI Workflow Credits
                    </div>
                    <div className="rounded bg-[var(--success-soft)] px-2.5 py-1.5 text-[var(--success)]">
                      + Nav added: Changelog (/changelog)
                    </div>
                    <div className="rounded border border-[var(--border)] px-2.5 py-1.5 text-[var(--text-muted)]">
                      Severity: CRITICAL (pricing) · Evidence linked to snapshot IDs
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
          </div>
        </section>

        {/* 4. Automated Website Testing */}
        <section id="testing" className="border-t border-[var(--border)] bg-[var(--bg-subtle)] py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="font-mono text-xs uppercase tracking-wider text-[var(--accent)]">
                Automated Website Testing
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                Every critical failure surface checked in one isolated browser run
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[var(--text-muted)]">
                Run automated exploration crawls or deterministic multi-step user journeys on websites
                you own and authorize.
              </p>
            </div>
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  icon: Globe,
                  title: "Links, Buttons & Redirects",
                  desc: "Discovers internal pages, catches 4xx/5xx dead links, non-functional buttons, and multi-hop redirect chains.",
                },
                {
                  icon: Terminal,
                  title: "JS & Network Telemetry",
                  desc: "Captures uncaught page exceptions, console errors, failed API/XHR requests, and broken image assets.",
                },
                {
                  icon: Monitor,
                  title: "Responsive & Accessibility",
                  desc: "Verifies Desktop (1440px), Tablet (768px), and Mobile (390px) overflow plus WCAG labeling, headings, and contrast math.",
                },
                {
                  icon: Lock,
                  title: "Authorized Form & Auth Flows",
                  desc: "Validates form error states and login flows using encrypted workspace credentials masked from all logs.",
                },
              ].map((card) => (
                <div
                  key={card.title}
                  className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5"
                >
                  <card.icon className="h-5 w-5 text-[var(--accent)]" />
                  <h3 className="mt-3 text-sm font-semibold">{card.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
                    {card.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. Competitor Intelligence */}
        <section id="competitors" className="border-t border-[var(--border)] py-16 sm:py-20">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-5">
              <p className="font-mono text-xs uppercase tracking-wider text-[var(--accent)]">
                Competitor Intelligence
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                Track pricing, positioning, and product shifts without noise
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[var(--text-muted)]">
                SiteIQ captures public competitor snapshots while respecting robots.txt, strips out
                ephemeral timestamps and ad banners, and compares historical versions visually.
              </p>
              <ul className="mt-6 space-y-2.5 text-sm text-[var(--text-muted)]">
                {[
                  "Side-by-side before/after screenshot slider and line diff",
                  "Categorized pricing, navigation, copy, feature, and tech stack detection",
                  "Evidence-backed AI positioning summaries referencing exact snapshot IDs",
                ].map((pt) => (
                  <li key={pt} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-5 lg:col-span-7">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-3 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <GitCompare className="h-4 w-4 text-[var(--accent)]" />
                  Snapshot Comparison Pipeline
                </span>
                <span className="font-mono text-[var(--text-subtle)]">robots.txt verified</span>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                {[
                  { label: "1. Capture", detail: "Full-page screenshot, pricing blocks, nav links, headings, stack signals" },
                  { label: "2. Normalize", detail: "Removes dynamic dates, live counters, session IDs, and ad slots" },
                  { label: "3. Classify", detail: "Flags critical pricing updates, new launches, and layout changes" },
                ].map((s) => (
                  <div
                    key={s.label}
                    className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3.5"
                  >
                    <div className="font-mono text-xs font-semibold text-[var(--text)]">{s.label}</div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">{s.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 6. Browser Automation Demonstration */}
        <section id="automation" className="border-t border-[var(--border)] bg-[var(--bg-subtle)] py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl">
                <p className="font-mono text-xs uppercase tracking-wider text-[var(--accent)]">
                  Natural-Language Browser Automation
                </p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                  Plain-English instructions compiled into safe Playwright actions
                </h2>
              </div>
              <div className="flex gap-2">
                {nlExamples.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedPromptIdx(idx)}
                    className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                      selectedPromptIdx === idx
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]"
                    }`}
                  >
                    Example {idx + 1}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-8 grid gap-6 lg:grid-cols-12">
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 lg:col-span-5">
                <div className="font-mono text-[11px] text-[var(--text-subtle)]">
                  INSTRUCTION INPUT
                </div>
                <p className="mt-3 text-sm leading-relaxed text-[var(--text)]">
                  &ldquo;{nlExamples[selectedPromptIdx]!.prompt}&rdquo;
                </p>
                <div className="mt-5 flex items-center gap-2 border-t border-[var(--border)] pt-4 text-xs text-[var(--text-muted)]">
                  <Shield className="h-4 w-4 text-[var(--accent)]" />
                  Destructive guardrails block checkout, account deletion, and outbound email sends.
                </div>
              </div>
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 lg:col-span-7">
                <div className="font-mono text-[11px] text-[var(--text-subtle)]">
                  COMPILED EXECUTION PLAN
                </div>
                <div className="mt-3 divide-y divide-[var(--border)]">
                  {nlExamples[selectedPromptIdx]!.steps.map((st, idx) => (
                    <div key={idx} className="flex items-center justify-between py-2.5 text-xs">
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-[var(--text-subtle)]">0{idx + 1}</span>
                        <span className="rounded bg-[var(--surface-muted)] px-2 py-0.5 font-mono font-medium">
                          {st.action}
                        </span>
                        <span className="text-[var(--text)]">{st.target}</span>
                      </div>
                      <span className="font-mono text-[11px] text-[var(--success)]">{st.guard}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 7. Monitoring & Reporting */}
        <section id="monitoring" className="border-t border-[var(--border)] py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="grid gap-8 lg:grid-cols-2">
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6">
                <Activity className="h-5 w-5 text-[var(--accent)]" />
                <h3 className="mt-3 text-lg font-semibold">Scheduled Monitoring & Alerts</h3>
                <p className="mt-2 text-sm text-[var(--text-muted)]">
                  Configurable checks for HTTP availability, response latency regressions, TLS/SSL
                  certificate expiration, normalized content changes, competitor updates, and test
                  suite regressions with retry backoff and rate limits.
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6">
                <FileText className="h-5 w-5 text-[var(--accent)]" />
                <h3 className="mt-3 text-lg font-semibold">Executive Reports & Exports</h3>
                <p className="mt-2 text-sm text-[var(--text-muted)]">
                  Generate structured health, regression, and competitor intelligence reports backed
                  by collected evidence, compare reporting periods, and export clean PDF or CSV
                  documents.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 8. Practical Use Cases */}
        <section className="border-t border-[var(--border)] bg-[var(--bg-subtle)] py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
              Built for teams shipping production web software
            </h2>
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  role: "Engineering & QA",
                  text: "Catch broken routes, JS errors, layout regressions, and accessibility failures before users report them.",
                },
                {
                  role: "Product & Growth",
                  text: "Verify pricing, onboarding, and signup forms while tracking competitor positioning shifts.",
                },
                {
                  role: "Digital Agencies",
                  text: "Isolate client websites into separate workspaces with scheduled uptime checks and exportable PDF reports.",
                },
                {
                  role: "Founders & Startups",
                  text: "Replace brittle manual click-throughs with plain-English automated browser verification.",
                },
              ].map((u) => (
                <div
                  key={u.role}
                  className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4"
                >
                  <div className="text-sm font-semibold">{u.role}</div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">{u.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 9. How SiteIQ Works */}
        <section id="how-it-works" className="border-t border-[var(--border)] py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">How SiteIQ works</h2>
            <div className="mt-8 grid gap-6 md:grid-cols-3">
              {[
                {
                  step: "01",
                  icon: Play,
                  title: "Add & Authorize Targets",
                  desc: "Create a workspace project, confirm ownership for active form/auth testing, or register public competitor URLs.",
                },
                {
                  step: "02",
                  icon: Eye,
                  title: "Run Isolated Workers",
                  desc: "Background Playwright workers navigate your site with SSRF guards, inspect telemetry, and stream screenshots over SSE.",
                },
                {
                  step: "03",
                  icon: FileText,
                  title: "Review Evidence & Export",
                  desc: "Triage prioritized findings linked to exact URLs and screenshots, track competitor diffs, and export PDF/CSV reports.",
                },
              ].map((s) => (
                <div
                  key={s.step}
                  className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-[var(--accent)]">STEP {s.step}</span>
                    <s.icon className="h-4 w-4 text-[var(--text-muted)]" />
                  </div>
                  <h3 className="mt-3 text-base font-semibold">{s.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">{s.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 10. Transparent Pricing / Beta Access */}
        <section id="pricing" className="border-t border-[var(--border)] bg-[var(--bg-subtle)] py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="font-mono text-xs uppercase tracking-wider text-[var(--accent)]">
                Access & Deployment Tiers
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                Transparent beta access with zero hidden paywalls
              </h2>
            </div>
            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {[
                {
                  name: "Self-Hosted / Open Beta",
                  price: "$0",
                  note: "Local SQLite + Playwright worker",
                  features: [
                    "Unlimited local test runs & snapshots",
                    "Full SSRF, prompt-defense & action guards",
                    "Deterministic evidence analyzer included",
                    "PDF & CSV report exports",
                  ],
                  cta: "Start Free Locally",
                },
                {
                  name: "Team Cloud",
                  price: "Beta Access",
                  note: "Vercel + Supabase + Worker node",
                  features: [
                    "Multi-member workspace RBAC & RLS",
                    "Supabase PostgreSQL & Storage persistence",
                    "Optional Gemini / OpenAI / Resend alerts",
                    "Configurable retention & audit logs",
                  ],
                  cta: "Create Workspace",
                },
                {
                  name: "Dedicated Worker",
                  price: "Custom",
                  note: "Isolated containerized browser fleet",
                  features: [
                    "Dedicated Dockerized Chromium workers",
                    "Custom frequency & concurrency quotas",
                    "Private network allowlisting controls",
                    "Priority engineering integration",
                  ],
                  cta: "Get Started",
                },
              ].map((tier) => (
                <div
                  key={tier.name}
                  className="flex flex-col justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6"
                >
                  <div>
                    <div className="text-sm font-semibold">{tier.name}</div>
                    <div className="mt-2 text-2xl font-semibold">{tier.price}</div>
                    <div className="mt-1 text-xs text-[var(--text-subtle)]">{tier.note}</div>
                    <ul className="mt-5 space-y-2 text-xs text-[var(--text-muted)]">
                      {tier.features.map((f) => (
                        <li key={f} className="flex items-start gap-2">
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Link
                    href={isAuthenticated ? "/app" : "/auth?mode=signup"}
                    className="mt-6 inline-flex h-9 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-4 text-xs font-medium hover:bg-[var(--border)]"
                  >
                    {tier.cta}
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 11. Frequently Asked Questions */}
        <section id="faq" className="border-t border-[var(--border)] py-16 sm:py-20">
          <div className="mx-auto max-w-3xl px-4 sm:px-6">
            <h2 className="text-2xl font-semibold tracking-tight">Frequently asked questions</h2>
            <div className="mt-6 divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--surface)]">
              {FAQ_ITEMS.map((item, i) => {
                const isOpen = openFaq === i;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : i)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-medium hover:bg-[var(--bg-subtle)]"
                      aria-expanded={isOpen}
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-4 text-xs leading-relaxed text-[var(--text-muted)]">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* 12. Footer */}
      <footer className="border-t border-[var(--border)] bg-[var(--bg-subtle)] py-10">
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6">
          <div>
            <SiteIQLogo />
            <p className="mt-2 text-xs text-[var(--text-muted)]">
              Automated website testing, competitor intelligence, and persistent monitoring.
            </p>
          </div>
          <div className="flex flex-wrap gap-5 text-xs text-[var(--text-muted)]">
            <a href="#testing" className="hover:text-[var(--text)]">
              Testing
            </a>
            <a href="#competitors" className="hover:text-[var(--text)]">
              Competitor Intelligence
            </a>
            <a href="#monitoring" className="hover:text-[var(--text)]">
              Monitoring
            </a>
            <Link href="/auth" className="hover:text-[var(--text)]">
              Sign In
            </Link>
            <Link href="/app" className="hover:text-[var(--text)]">
              Dashboard
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
