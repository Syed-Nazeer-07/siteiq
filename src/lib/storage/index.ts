import fs from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/db";

function getStorageDir(): string {
  return process.env.SITEIQ_STORAGE_DIR
    ? path.resolve(process.env.SITEIQ_STORAGE_DIR)
    : path.resolve(process.cwd(), "data", "storage");
}

function safeResolveStoragePath(key: string): string {
  const base = getStorageDir();
  const normalized = key.replace(/\\/g, "/").replace(/^\/+/, "");
  const resolved = path.resolve(base, normalized);
  if (!resolved.startsWith(base + path.sep) && resolved !== base) {
    throw new Error("Invalid storage key path");
  }
  return resolved;
}

export async function saveArtifactBuffer(
  storageKey: string,
  buffer: Buffer,
  mimeType = "image/png"
): Promise<void> {
  if (isSupabaseConfigured()) {
    const client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false } }
    );
    const bucket = process.env.SUPABASE_STORAGE_BUCKET || "siteiq-artifacts";
    const { error } = await client.storage.from(bucket).upload(storageKey, buffer, {
      contentType: mimeType,
      upsert: true,
    });
    if (error) {
      throw new Error(`Supabase Storage upload failed (${bucket}/${storageKey}): ${error.message}`);
    }
    return;
  }

  const dest = safeResolveStoragePath(storageKey);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.writeFile(dest, buffer);
}

export async function readArtifactBuffer(storageKey: string): Promise<Buffer | null> {
  if (isSupabaseConfigured()) {
    const client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false } }
    );
    const bucket = process.env.SUPABASE_STORAGE_BUCKET || "siteiq-artifacts";
    const { data, error } = await client.storage.from(bucket).download(storageKey);
    if (!error && data) {
      const ab = await data.arrayBuffer();
      return Buffer.from(ab);
    }
  }

  try {
    const dest = safeResolveStoragePath(storageKey);
    return await fs.readFile(dest);
  } catch {
    return null;
  }
}

export function getStorageMode(): "supabase" | "local" {
  return isSupabaseConfigured() ? "supabase" : "local";
}
