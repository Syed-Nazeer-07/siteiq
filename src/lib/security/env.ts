import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

interface LocalSecrets {
  sessionSecret: string;
  credentialsEncryptionKey: string;
}

const PLACEHOLDER_PATTERNS = [
  "replace-with",
  "dev-session-secret",
  "dev-local",
  "fallback",
  "changeme",
  "example",
  "your-",
  "secret-here",
];

let cachedLocalSecrets: LocalSecrets | null = null;

export function isWeakOrPlaceholderSecret(value: string | undefined | null): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (trimmed.length < 32) return true;
  const lower = trimmed.toLowerCase();
  return PLACEHOLDER_PATTERNS.some((pat) => lower.includes(pat));
}

function getOrCreateLocalSecrets(): LocalSecrets {
  if (cachedLocalSecrets) return cachedLocalSecrets;

  if (process.env.SITEIQ_EPHEMERAL_TEST_SECRETS === "1" || process.env.VITEST === "true") {
    cachedLocalSecrets = {
      sessionSecret: crypto.randomBytes(32).toString("hex"),
      credentialsEncryptionKey: crypto.randomBytes(32).toString("hex"),
    };
    return cachedLocalSecrets;
  }

  const filePath = path.resolve(process.cwd(), "data", ".local-secrets.json");
  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as Partial<LocalSecrets>;
      if (
        parsed.sessionSecret &&
        parsed.credentialsEncryptionKey &&
        !isWeakOrPlaceholderSecret(parsed.sessionSecret) &&
        !isWeakOrPlaceholderSecret(parsed.credentialsEncryptionKey)
      ) {
        cachedLocalSecrets = {
          sessionSecret: parsed.sessionSecret,
          credentialsEncryptionKey: parsed.credentialsEncryptionKey,
        };
        return cachedLocalSecrets;
      }
    }
  } catch {
    // Regenerate cleanly below if unreadable
  }

  const generated: LocalSecrets = {
    sessionSecret: crypto.randomBytes(32).toString("hex"),
    credentialsEncryptionKey: crypto.randomBytes(32).toString("hex"),
  };
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(generated, null, 2), { mode: 0o600 });
  cachedLocalSecrets = generated;
  return generated;
}

export function resetCachedLocalSecretsForTests(): void {
  cachedLocalSecrets = null;
}

export function getSessionSecret(): string {
  const envVal = process.env.SESSION_SECRET;
  const isProd =
    process.env.NODE_ENV === "production" &&
    process.env.SITEIQ_EPHEMERAL_TEST_SECRETS !== "1" &&
    process.env.VITEST !== "true";

  if (envVal) {
    if (isProd && isWeakOrPlaceholderSecret(envVal)) {
      throw new Error(
        "Security configuration error: SESSION_SECRET is too short (<32 chars) or uses a placeholder value in production."
      );
    }
    if (!isWeakOrPlaceholderSecret(envVal)) {
      return envVal.trim();
    }
  }

  if (isProd) {
    throw new Error(
      "Security configuration error: SESSION_SECRET environment variable must be set (min 32 characters) in production."
    );
  }

  return getOrCreateLocalSecrets().sessionSecret;
}

export function getCredentialsEncryptionKeyMaterial(): string {
  const envVal = process.env.CREDENTIALS_ENCRYPTION_KEY;
  const isProd =
    process.env.NODE_ENV === "production" &&
    process.env.SITEIQ_EPHEMERAL_TEST_SECRETS !== "1" &&
    process.env.VITEST !== "true";

  if (envVal) {
    if (isProd && isWeakOrPlaceholderSecret(envVal)) {
      throw new Error(
        "Security configuration error: CREDENTIALS_ENCRYPTION_KEY is too short (<32 chars) or uses a placeholder value in production."
      );
    }
    if (!isWeakOrPlaceholderSecret(envVal)) {
      return envVal.trim();
    }
  }

  if (isProd) {
    throw new Error(
      "Security configuration error: CREDENTIALS_ENCRYPTION_KEY environment variable must be set (min 32 characters) in production."
    );
  }

  return getOrCreateLocalSecrets().credentialsEncryptionKey;
}

export function assertSecureProductionConfig(): {
  ok: boolean;
  issues: string[];
} {
  const issues: string[] = [];
  if (isWeakOrPlaceholderSecret(process.env.SESSION_SECRET)) {
    issues.push("SESSION_SECRET missing or weaker than 32 characters");
  }
  if (isWeakOrPlaceholderSecret(process.env.CREDENTIALS_ENCRYPTION_KEY)) {
    issues.push("CREDENTIALS_ENCRYPTION_KEY missing or weaker than 32 characters");
  }
  if (process.env.SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS && process.env.NODE_ENV === "production") {
    issues.push("SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS is set in production environment");
  }
  return { ok: issues.length === 0, issues };
}
