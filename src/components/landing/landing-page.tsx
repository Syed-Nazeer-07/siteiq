import React from "react";
import Link from "next/link";
import { SiteIQLogo } from "@/components/siteiq-logo";
import { BrowserReplay } from "./browser-replay";
import { QuickCheck } from "./quick-check";
import { Reveal } from "./reveal";
import { ThemeToggle } from "./theme-toggle";

const WRAP = "mx-auto w-full max-w-[86rem] px-5 sm:px-8";

const NAV = [
  { href: "#testing", label: "Testing" },
  { href: "#monitoring", label: "Monitoring" },
  { href: "#competitors", label: "Competitors" },
  { href: "#faq", label: "Questions" },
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

/* Illustrative bar heights for the monitoring example; one slow outlier. */
const BARS = [38, 42, 35, 46, 40, 37, 48, 41, 36, 43, 39, 45, 44, 36, 41, 100, 57, 43, 40, 38, 44, 46, 39, 42];

const Row = ({
  id,
  title,
  body,
  children,
}: {
  id: string;
  title: string;
  body: string;
  children: React.ReactNode;
}) => (
  <Reveal className="scroll-mt-24 border-b border-[var(--border)] py-14 last:border-0">
    <div id={id} className="rise grid scroll-mt-28 items-center gap-6 lg:grid-cols-[4fr_4fr_4fr] lg:gap-12">
      <h2 className="display text-3xl sm:text-4xl">{title}</h2>
      <p className="text-lg text-[var(--text-muted)]">{body}</p>
      <div className="border-l-4 border-[var(--text)] pl-6">{children}</div>
    </div>
  </Reveal>
);

const Line = ({ label, value, className = "" }: { label: string; value: React.ReactNode; className?: string }) => (
  <p className={`flex justify-between gap-4 border-b border-[var(--border)] py-2 font-semibold ${className}`}>
    <span>{label}</span>
    <span className="tabular-nums">{value}</span>
  </p>
);

export function LandingPage({ isAuthenticated }: { isAuthenticated: boolean }) {
  const primaryHref = isAuthenticated ? "/app" : "/auth?mode=signup";
  const primary =
    "lift h-11 items-center whitespace-nowrap rounded-[3px] bg-[var(--accent)] px-4 text-sm font-bold text-[var(--on-accent)] hover:bg-[var(--accent-hover)] sm:px-6";

  return (
    <div className="min-h-screen overflow-x-clip">
      <header className="sticky top-0 z-40 bg-[var(--bg)]/90 backdrop-blur-md">
        <div className={WRAP}>
          <div className="flex h-20 items-center justify-between gap-3 border-b-2 border-[var(--text)]">
            <Link href="/" aria-label="SiteIQ home">
              <SiteIQLogo size={28} />
            </Link>
            <nav className="hidden gap-9 font-semibold lg:flex" aria-label="Main">
              {NAV.map((item) => (
                <a key={item.href} href={item.href} className="py-2 hover:text-[var(--accent)]">
                  {item.label}
                </a>
              ))}
            </nav>
            <div className="flex items-center gap-2 sm:gap-5">
              <ThemeToggle />
              {!isAuthenticated && (
                <Link href="/auth" className="whitespace-nowrap py-2 text-sm font-bold hover:text-[var(--accent)]">
                  Sign in
                </Link>
              )}
              <Link href={primaryHref} className={`${primary} ${isAuthenticated ? "inline-flex" : "hidden sm:inline-flex"}`}>
                {isAuthenticated ? "Open workspace" : "Create free account"}
              </Link>
            </div>
          </div>
        </div>
      </header>

      <main>
        <section className={`${WRAP} pb-20 pt-10 sm:pt-16 lg:pb-24`}>
          <h1 className="display mb-10 text-[clamp(2.25rem,7.2vw,6.25rem)] leading-[0.98] tracking-[-0.035em] sm:mb-14">
            <span className="line-mask">
              <span>Find the broken part</span>
            </span>
            <span className="line-mask">
              <span style={{ ["--delay" as string]: "110ms" }}>before visitors do.</span>
            </span>
          </h1>
          <QuickCheck isAuthenticated={isAuthenticated} />
        </section>

        <section id="testing" className="scroll-mt-20 bg-[var(--band)] py-20 text-[var(--on-band)]">
          <div className={WRAP}>
            <Reveal className="mb-12">
              <div className="rise flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
                <h2 className="display max-w-2xl text-4xl leading-[1.04] sm:text-5xl">
                  The full test drives a real browser.
                </h2>
                <p className="max-w-md text-lg text-[var(--on-band-muted)]">
                  Follow each action as it happens. Pause or stop the run, and open the screenshot behind any finding.
                </p>
              </div>
            </Reveal>
            <BrowserReplay />
          </div>
        </section>

        <div className={`${WRAP} py-6`}>
          <Row
            id="monitoring"
            title="Monitoring"
            body="Find out if your site is down, slow, changed, or its certificate is about to expire. Scheduled checks run about once a day."
          >
            <p className="mb-2 text-sm text-[var(--text-subtle)]">Example response times</p>
            <div className="flex h-20 items-end gap-[3px]" aria-hidden="true">
              {BARS.map((height, i) => (
                <span
                  key={i}
                  className={`grow flex-1 ${height === 100 ? "bg-[var(--danger)]" : "bg-[var(--accent)]"}`}
                  style={{ height: `${height}%`, ["--delay" as string]: `${i * 30}ms` }}
                />
              ))}
            </div>
            <Line label="One slow response" value="flagged" />
          </Row>
          <Row
            id="competitors"
            title="Competitors"
            body="Save snapshots of public competitor pages and see pricing, feature and message changes side by side. Robots rules are respected."
          >
            <p className="mb-1 text-sm text-[var(--text-subtle)]">Example change</p>
            <Line label="Pro plan, before" value={<span className="strike">$19</span>} />
            <Line label="Pro plan, after" value="$24" className="text-[var(--accent)]" />
            <Line label="Annual billing" value="added" />
          </Row>
          <Row
            id="reports"
            title="Reports"
            body="Hand over evidence, not opinions. Each finding carries the page it came from and its screenshot."
          >
            <p className="mb-1 text-sm text-[var(--text-subtle)]">Export formats</p>
            <Line label="Report with evidence" value="PDF" />
            <Line label="Findings table" value="CSV" />
          </Row>
        </div>

        <section id="faq" className={`${WRAP} scroll-mt-24 border-t-2 border-[var(--text)] py-16`}>
          <div className="grid gap-8 lg:grid-cols-[4fr_8fr] lg:gap-12">
            <h2 className="display text-3xl sm:text-4xl">Questions</h2>
            <div>
              {FAQ.map((item) => (
                <details key={item.q} className="group border-b border-[var(--border)] py-5 first:pt-0">
                  <summary className="flex list-none justify-between gap-4 text-lg font-bold [&::-webkit-details-marker]:hidden">
                    {item.q}
                    <span aria-hidden="true" className="text-[var(--accent)] transition-transform group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="enter mt-2 max-w-2xl text-[var(--text-muted)]">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-[var(--ink)] text-[var(--on-ink)]">
        <div className={`${WRAP} flex flex-col items-start justify-between gap-6 py-14 sm:flex-row sm:items-center`}>
          <div>
            <p className="display text-3xl sm:text-4xl">Test a site you own.</p>
            <p className="mt-2 text-sm opacity-70">Only test websites you are allowed to test.</p>
          </div>
          <Link href={primaryHref} className={`${primary} inline-flex h-14 !text-base`}>
            {isAuthenticated ? "Open workspace" : "Create free account"}
          </Link>
        </div>
      </footer>
    </div>
  );
}
