import type { SiteIQDatabase } from "./interface";
import { SqliteSiteIQDatabase } from "./sqlite-adapter";
import { SupabaseSiteIQDatabase } from "./supabase-adapter";

let cachedDb: SiteIQDatabase | null = null;

export function isSupabaseConfigured(): boolean {
  if (process.env.SITEIQ_FORCE_LOCAL_DB === "1") return false;
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

export function getDb(): SiteIQDatabase {
  if (cachedDb) return cachedDb;
  if (isSupabaseConfigured()) {
    cachedDb = new SupabaseSiteIQDatabase(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );
  } else {
    cachedDb = new SqliteSiteIQDatabase();
  }
  return cachedDb;
}

export function resetDbForTests(): void {
  cachedDb = null;
}

export type { SiteIQDatabase } from "./interface";
export * from "./types";
