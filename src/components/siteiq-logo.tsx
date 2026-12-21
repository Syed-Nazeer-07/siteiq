import React from "react";

export function SiteIQLogo({
  size = 24,
  showWordmark = true,
  className = "",
}: {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="1.5"
          y="1.5"
          width="25"
          height="25"
          rx="6"
          stroke="currentColor"
          strokeWidth="1.75"
          className="text-[var(--text)]"
        />
        <path
          d="M8.5 14L12.25 17.75L19.75 10.25"
          stroke="#2563EB"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="20.5" cy="20.5" r="2" fill="currentColor" className="text-[var(--text)]" />
      </svg>
      {showWordmark && (
        <span className="text-[15px] font-semibold tracking-tight text-[var(--text)]">
          SiteIQ
        </span>
      )}
    </span>
  );
}
