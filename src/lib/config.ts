const REQUIRED_WHEN_HOSTED = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SESSION_SECRET",
  "CREDENTIALS_ENCRYPTION_KEY",
];

/**
 * Names (never values) of settings a hosted deployment is missing.
 * Serverless filesystems are read-only, so SQLite cannot stand in for Postgres there.
 */
export function getMissingConfig(): string[] {
  if (!process.env.VERCEL) return [];
  return REQUIRED_WHEN_HOSTED.filter((name) => !process.env[name]);
}

export const SETUP_MESSAGE =
  "Accounts are not set up on this deployment yet. The free site check on the home page still works.";
