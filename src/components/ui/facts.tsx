import React from "react";

/** A row of outlined blocks that says what a section does, or sums up what is in it. */
export function Facts({ items, stacked = false }: { items: Array<{ title: React.ReactNode; text: string }>; stacked?: boolean }) {
  return (
    <ul className={stacked ? "grid gap-4" : "grid gap-4 sm:grid-cols-2 lg:flex"}>
      {items.map((item) => (
        <li key={item.text} className="flex-1 rounded-md border-2 border-t-[10px] border-[var(--rule)] border-t-[var(--highlight)] p-5">
          <p className="display text-2xl">{item.title}</p>
          <p className="mt-1.5 text-sm text-[var(--text-muted)]">{item.text}</p>
        </li>
      ))}
    </ul>
  );
}
