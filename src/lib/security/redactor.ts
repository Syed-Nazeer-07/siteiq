import { stripVTControlCharacters } from "node:util";
import crypto from "node:crypto";
import { getCredentialsEncryptionKeyMaterial } from "./env";

function getEncryptionKey(): Buffer {
  const raw = getCredentialsEncryptionKeyMaterial();
  return crypto.createHash("sha256").update(raw).digest();
}

export function encryptSecretJson(payload: Record<string, unknown>): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}.${tag.toString("base64")}.${encrypted.toString("base64")}`;
}

export function decryptSecretJson<T = Record<string, string>>(token: string | null): T | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const key = getEncryptionKey();
    const iv = Buffer.from(parts[0]!, "base64");
    const tag = Buffer.from(parts[1]!, "base64");
    const ciphertext = Buffer.from(parts[2]!, "base64");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    return JSON.parse(decrypted) as T;
  } catch {
    return null;
  }
}

export function redactSecrets(input: string, knownSecrets: string[] = []): string {
  // Browser errors arrive with terminal colour codes, which would show as stray characters.
  let out = stripVTControlCharacters(input);
  for (const secret of knownSecrets) {
    if (secret && secret.length >= 3) {
      out = out.split(secret).join("[REDACTED]");
    }
  }
  out = out
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, "$1[REDACTED]")
    .replace(/(password["':=\s]+)[^\s"',;]+/gi, "$1[REDACTED]")
    .replace(/(api[_-]?key["':=\s]+)[^\s"',;]+/gi, "$1[REDACTED]")
    .replace(/(token["':=\s]+)[^\s"',;]+/gi, "$1[REDACTED]");
  return out;
}
