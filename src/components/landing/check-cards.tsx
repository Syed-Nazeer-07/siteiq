import React from "react";

const card = "lift rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 hover:border-[var(--accent)]";
const stage = "mb-6 flex h-28 items-center justify-center rounded-xl bg-[var(--bg)] px-5";

/** Four checks, each with a small moving picture of what goes wrong. */
export function CheckCards() {
  return (
    <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <article className={card}>
        <div className={stage} aria-hidden="true">
          <span className="h-4 w-4 rounded-full bg-[var(--accent)]" />
          <span className="h-0.5 flex-1 bg-[var(--border-strong)]" />
          <span className="h-4 w-4 rounded-full bg-[var(--accent)]" />
          <span className="h-0.5 flex-1 bg-[var(--border-strong)]" />
          <span className="broken rounded-md bg-[var(--danger)] px-2 py-1 text-xs font-bold text-white">404</span>
        </div>
        <h3 className="text-lg font-bold">Links</h3>
        <p className="mt-1 text-sm text-[var(--text-muted)]">Pages your visitors click that lead nowhere.</p>
      </article>

      <article className={card}>
        <div className={stage} aria-hidden="true">
          <span className="h-3 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
            <span className="speed block h-full rounded-full bg-[var(--accent)]" />
          </span>
        </div>
        <h3 className="text-lg font-bold">Speed</h3>
        <p className="mt-1 text-sm text-[var(--text-muted)]">How long your page takes to answer.</p>
      </article>

      <article className={card}>
        <div className={stage} aria-hidden="true">
          <span className="resize relative block h-20 overflow-hidden rounded-lg border-2 border-[var(--text)] p-2">
            <span className="block h-2 w-24 rounded bg-[var(--accent)]" />
            <span className="mt-2 block h-2 w-20 rounded bg-[var(--surface-muted)]" />
            <span className="mt-2 block h-4 w-24 rounded bg-[var(--danger)] opacity-70" />
          </span>
        </div>
        <h3 className="text-lg font-bold">Phones</h3>
        <p className="mt-1 text-sm text-[var(--text-muted)]">Layouts that break on small screens.</p>
      </article>

      <article className={card}>
        <div className={`${stage} flex-col !items-stretch gap-2`} aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span key={i} className="flex items-center gap-2">
              <span
                className="tick flex h-4 w-4 items-center justify-center rounded-full bg-[var(--success)] text-[10px] text-white"
                style={{ animationDelay: `${i * 0.5}s` }}
              >
                ✓
              </span>
              <span className="h-2 flex-1 rounded-full bg-[var(--surface-muted)]" />
            </span>
          ))}
        </div>
        <h3 className="text-lg font-bold">Security</h3>
        <p className="mt-1 text-sm text-[var(--text-muted)]">Missing protections that browsers look for.</p>
      </article>
    </div>
  );
}
