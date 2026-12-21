import crypto from "node:crypto";

export interface NormalizationResult {
  normalizedText: string;
  normalizedHash: string;
  noiseLinesFiltered: number;
}

const NOISE_LINE_PATTERNS: RegExp[] = [
  /^(?:updated|last updated|refreshed|generated|timestamp|server time)\b.*$/i,
  /\b\d+\s+(?:second|seconds|sec|minute|minutes|min|hour|hours|hr|day|days)\s+ago\b/i,
  /\b\d{4}-\d{2}-\d{2}[t\s]\d{2}:\d{2}:\d{2}(?:\.\d+)?z?\b/i,
  /\b\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm|utc|gmt|ist|pst|est)\b/i,
  /^(?:sponsored|advertisement|ad banner|promoted|cookie consent|accept all cookies)\b.*$/i,
  /\b(?:active visitors|online now|live viewers|current session|request id|trace id)\s*[:#]?\s*[a-z0-9-]+/i,
];

export function normalizePageText(rawText: string): NormalizationResult {
  const lines = rawText.split(/\r?\n/);
  const kept: string[] = [];
  let noiseLinesFiltered = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.replace(/\s+/g, " ").trim();
    if (!trimmed) continue;

    // Strip embedded dynamic tokens/timestamps inline
    const cleaned = trimmed
      .replace(/\b\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?\b/g, "")
      .replace(/\b(?:request|session|trace|nonce)[_-]?id\s*[:=]\s*[A-Za-z0-9._-]{6,}/gi, "")
      .replace(/\s+/g, " ")
      .trim();

    if (!cleaned || NOISE_LINE_PATTERNS.some((pat) => pat.test(cleaned))) {
      noiseLinesFiltered += 1;
      continue;
    }

    kept.push(cleaned);
  }

  const normalizedText = kept.join("\n");
  const normalizedHash = crypto.createHash("sha256").update(normalizedText).digest("hex");

  return {
    normalizedText,
    normalizedHash,
    noiseLinesFiltered,
  };
}
