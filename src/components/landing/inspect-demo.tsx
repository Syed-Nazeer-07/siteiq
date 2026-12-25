import React from "react";

/** A looping, clearly labelled example of a page being inspected. */
export function InspectDemo() {
  const bar = "rounded-full bg-[var(--surface-muted)]";
  return (
    <figure className="relative">
      <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-lift)]">
        <div className="flex items-center gap-1.5 border-b border-[var(--border)] px-4 py-3">
          <span className="h-2.5 w-2.5 rounded-full bg-[#ff6b5e]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#ffbe3d]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#35c98e]" />
          <span className="ml-3 flex-1 rounded-md bg-[var(--bg)] px-3 py-1 font-mono text-xs text-[var(--text-subtle)]">
            your-shop.example
          </span>
        </div>

        <div className="relative h-[22rem] p-5" aria-hidden="true">
          <div className="demo-beam" />

          <div className="flex items-center justify-between">
            <span className={`${bar} h-4 w-20`} />
            <span className="flex gap-3">
              <span className={`${bar} h-3 w-10`} />
              <span className={`${bar} h-3 w-10`} />
              <span className="relative">
                <span className={`${bar} block h-3 w-12`} />
                <span className="demo-mark -inset-1.5" style={{ animationDelay: "0.3s" }} />
              </span>
            </span>
          </div>
          <span className="demo-pin right-3 top-12" style={{ animationDelay: "0.4s" }}>
            Link leads to a missing page
          </span>

          <div className="mt-12 grid grid-cols-[1fr_8rem] gap-5">
            <div className="space-y-3 pt-2">
              <span className={`${bar} block h-6 w-11/12`} />
              <span className={`${bar} block h-6 w-7/12`} />
              <span className={`${bar} block h-3 w-full`} />
              <span className={`${bar} block h-3 w-10/12`} />
            </div>
            <div className="relative h-32 rounded-xl bg-gradient-to-br from-[var(--accent-soft)] to-[var(--surface-muted)]">
              <span className="demo-mark -inset-1.5" style={{ animationDelay: "2s" }} />
            </div>
          </div>
          <span className="demo-pin right-3 top-[13.5rem]" style={{ animationDelay: "2.1s" }}>
            Image has no description
          </span>

          <div className="relative mt-16 w-fit">
            <span className="block h-10 w-36 rounded-xl bg-[var(--accent)] opacity-80" />
            <span className="demo-mark -inset-1.5" style={{ animationDelay: "3.9s" }} />
          </div>
          <span className="demo-pin bottom-3 left-44" style={{ animationDelay: "4s" }}>
            Button is cut off on phones
          </span>
        </div>
      </div>
      <figcaption className="mt-3 text-center text-xs text-[var(--text-subtle)]">
        Example of problems a full browser test points out
      </figcaption>
    </figure>
  );
}
