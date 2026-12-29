import React from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function Button({
  children,
  variant = "primary",
  size = "md",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
}) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-md border-2 border-transparent font-bold transition-colors duration-150 active:translate-y-[0.5px] disabled:opacity-50 disabled:pointer-events-none cursor-pointer";
  const variants = {
    primary: "bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)]",
    secondary:
      "bg-[var(--surface)] text-[var(--text)] border-[var(--rule,var(--border-strong))] hover:bg-[var(--surface-muted)]",
    ghost: "text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-muted)]",
    danger: "bg-[var(--danger)] text-white hover:opacity-90",
  };
  const sizes = {
    sm: "h-9 px-3 text-[13px]",
    md: "h-10 px-4 text-sm",
    lg: "h-12 px-6 text-base",
  };
  return (
    <button className={cn(base, variants[variant], sizes[size], className)} {...props}>
      {children}
    </button>
  );
}

export function Input({
  className = "",
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-10 w-full rounded-md border-2 border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] placeholder:text-[var(--text-subtle)] focus:border-[var(--accent)] focus:outline-none",
        className
      )}
      {...props}
    />
  );
}

export function Textarea({
  className = "",
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "w-full rounded-md border-2 border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] placeholder:text-[var(--text-subtle)] focus:border-[var(--accent)] focus:outline-none",
        className
      )}
      {...props}
    />
  );
}

export function Select({
  className = "",
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-10 w-full rounded-md border-2 border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none",
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function StatusBadge({
  status,
  className = "",
}: {
  status: string;
  className?: string;
}) {
  const s = status.toLowerCase();
  let tone = "bg-[var(--surface-muted)] text-[var(--text-muted)]";
  if (["completed", "passed", "healthy", "resolved", "online", "true"].includes(s)) {
    tone = "bg-[var(--success-soft)] text-[var(--success)]";
  } else if (["running", "queued", "changed", "info"].includes(s)) {
    tone = "bg-[var(--accent-soft)] text-[var(--accent)]";
  } else if (["paused", "degraded", "medium", "warning", "incomplete"].includes(s)) {
    tone = "bg-[var(--warning-soft)] text-[var(--warning)]";
  } else if (
    ["failed", "down", "critical", "high", "error", "blocked_by_captcha", "stopped"].includes(s)
  ) {
    tone = "bg-[var(--danger-soft)] text-[var(--danger)]";
  }

  return (
    <span className={cn("inline-flex items-center rounded-[3px] px-2 py-0.5 text-xs font-bold", tone, className)}>
      {s === "incomplete" ? "Not fully tested" : status.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())}
    </span>
  );
}

export function Panel({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border-2 border-[var(--rule,var(--border))] bg-[var(--surface)]",
        className
      )}
    >
      {children}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border-2 border-l-[14px] border-[var(--rule,var(--border))] border-l-[var(--accent)] bg-[var(--bg-subtle)] px-6 py-10">
      <h3 className="text-xl font-extrabold text-[var(--text)]">{title}</h3>
      <p className="mt-1 max-w-xl text-sm text-[var(--text-muted)]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border-2 border-[var(--rule,var(--border))] bg-[var(--surface)] p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--text)]">{title}</h2>
            {description && (
              <p className="mt-1 text-xs text-[var(--text-muted)]">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded px-2 py-1 text-xs text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
            aria-label="Close dialog"
          >
            Esc
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
