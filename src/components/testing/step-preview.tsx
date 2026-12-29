"use client";

import { compileNaturalLanguageTest } from "@/lib/browser/nl-compiler";

/** What SiteIQ will actually do with typed instructions, shown before anything runs. */
export function StepPreview({ prompt, url }: { prompt: string; url: string }) {
  if (!prompt.trim()) return null;
  const { steps, notUnderstood, blockedReason } = compileNaturalLanguageTest(prompt, url);
  if (blockedReason) {
    return <p className="mt-2 text-sm text-[var(--danger)]">{blockedReason}</p>;
  }
  // The opening visit and closing screenshot happen every time, so they say nothing about the request.
  const actions = steps.slice(1).filter((s) => !(s.type === "screenshot" && s.label === "Final verification state"));

  return (
    <div aria-live="polite" className="mt-2 space-y-2 text-sm">
      {actions.length > 0 && (
        <div>
          <p className="font-medium">SiteIQ will open the website, then:</p>
          <ol className="list-decimal pl-5 text-[var(--text-muted)]">
            {actions.map((step, i) => (
              <li key={i}>{step.description}</li>
            ))}
          </ol>
        </div>
      )}
      {notUnderstood.length > 0 && (
        <div className="rounded-lg border border-[var(--warning)]/40 bg-[var(--warning-soft)] px-3 py-2">
          <p className="font-medium text-[var(--warning)]">Not understood, so it will not be tested:</p>
          <ul className="list-disc pl-5">
            {notUnderstood.map((clause, i) => (
              <li key={i}>{clause}</li>
            ))}
          </ul>
          <p className="mt-1 text-[var(--text-muted)]">
            Try: go to pricing, click Get started, fill email with a@b.com, verify &quot;Welcome&quot; is shown.
          </p>
        </div>
      )}
    </div>
  );
}
