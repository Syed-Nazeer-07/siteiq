/**
 * Deterministic UTC timestamp formatters so SSR and browser hydration always
 * produce identical text regardless of server or client locale/timezone.
 */

function parseDateValue(value: string | number | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatUtcDate(value: string | number | Date | null | undefined): string {
  const d = parseDateValue(value);
  if (!d) return "—";
  return d.toISOString().slice(0, 10);
}

export function formatUtcTime(
  value: string | number | Date | null | undefined,
  includeSeconds = false
): string {
  const d = parseDateValue(value);
  if (!d) return "—";
  const iso = d.toISOString();
  return includeSeconds ? `${iso.slice(11, 19)} UTC` : `${iso.slice(11, 16)} UTC`;
}

export function formatUtcDateTime(value: string | number | Date | null | undefined): string {
  const d = parseDateValue(value);
  if (!d) return "—";
  const iso = d.toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}
