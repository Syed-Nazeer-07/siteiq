import React from "react";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-[var(--rule)] pb-5">
      <div className="min-w-0">
        <h1 className="text-3xl sm:text-5xl">{title}</h1>
        <p className="mt-2 max-w-2xl text-base text-[var(--text-muted)]">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
