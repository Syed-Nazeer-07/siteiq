/** Accepts "example.com" as well as a full URL. Safe to import in the browser. */
export function normalizeInputUrl(input: string): string {
  const trimmed = input.trim();
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}
