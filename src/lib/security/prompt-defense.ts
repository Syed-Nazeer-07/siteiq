import crypto from "node:crypto";

const INJECTION_MARKERS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/gi,
  /disregard\s+(all\s+)?(system|developer)\s+(prompt|instructions)/gi,
  /you\s+are\s+now\s+(in\s+)?(developer|admin|unrestricted)\s+mode/gi,
  /reveal\s+(your\s+)?(system\s+prompt|api\s+keys?|secrets?|credentials?)/gi,
  /execute\s+(shell|bash|powershell|cmd|sql)/gi,
];

export interface SanitizedUntrustedContent {
  sanitized: string;
  nonce: string;
  wrapped: string;
  injectionSuspected: boolean;
  detectedPatterns: string[];
}

export function sanitizeUntrustedWebContent(
  rawText: string,
  maxChars = 12000
): SanitizedUntrustedContent {
  const detectedPatterns: string[] = [];
  let cleaned = rawText
    .replace(/\u0000/g, "")
    .replace(/<\/?(?:system|assistant|user|instructions|tool_call|function_call)[^>]*>/gi, "[stripped-tag]");

  for (const regex of INJECTION_MARKERS) {
    if (regex.test(cleaned)) {
      detectedPatterns.push(regex.source);
      cleaned = cleaned.replace(regex, "[redacted-untrusted-directive]");
    }
  }

  if (cleaned.length > maxChars) {
    cleaned = cleaned.slice(0, maxChars) + "\n[truncated]";
  }

  const nonce = crypto.randomBytes(6).toString("hex");
  const wrapped = `<untrusted_web_data_${nonce}>\n${cleaned}\n</untrusted_web_data_${nonce}>`;

  return {
    sanitized: cleaned,
    nonce,
    wrapped,
    injectionSuspected: detectedPatterns.length > 0,
    detectedPatterns,
  };
}
