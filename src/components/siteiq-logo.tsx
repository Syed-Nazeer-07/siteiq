import React from "react";

/** The Q is the mark: a teal lens with a coral tail. */
function Mark({ size, lens = "var(--accent)" }: { size: number; lens?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 30 30" fill="none" aria-hidden="true" className="shrink-0">
      <circle cx="13.5" cy="14" r="9.2" stroke={lens} strokeWidth="5.6" />
      <path d="M14 15l13 13" stroke="var(--spark)" strokeWidth="5.6" />
    </svg>
  );
}

export function SiteIQLogo({
  size = 26,
  showWordmark = true,
  className = "",
  onDark = false,
}: {
  size?: number;
  showWordmark?: boolean;
  className?: string;
  /** On the app's dark header the lens needs the lighter colour. */
  onDark?: boolean;
}) {
  if (!showWordmark) return <Mark size={size} />;
  return (
    <span className={`inline-flex select-none items-center ${className}`}>
      <span className="sr-only">SiteIQ</span>
      <span aria-hidden="true" className="display leading-none tracking-tight" style={{ fontSize: size * 0.92 }}>
        SiteI
      </span>
      <span aria-hidden="true" className="ml-px translate-y-[4%]">
        <Mark size={Math.round(size * 0.98)} lens={onDark ? "var(--highlight)" : undefined} />
      </span>
    </span>
  );
}
