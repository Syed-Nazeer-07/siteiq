/** The public address of this deployment, for links that search engines read. */
export function siteUrl(): string {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return (host ? `https://${host}` : (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000")).replace(/\/$/, "");
}
