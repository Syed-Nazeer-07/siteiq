import React from "react";

/** A lens over an address bar: SiteIQ looks closely at pages. */
export function SiteIQLogo({
  size = 26,
  showWordmark = true,
  className = "",
}: {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}) {
  return (
    <span className={`inline-flex select-none items-center gap-2 ${className}`}>
      <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true" className="shrink-0">
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.5" />
        <path d="M18.8 18.8L25 25" stroke="var(--signal)" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M8 12h8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      {showWordmark && (
        <span className="font-[family-name:var(--font-display-face)] text-lg font-bold tracking-tight">
          SiteIQ
        </span>
      )}
    </span>
  );
}
