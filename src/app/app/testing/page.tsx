import { NewTestClient } from "@/components/testing/new-test-client";
import { getAuthContext } from "@/lib/auth/session";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function NewTestPage() {
  const auth = await getAuthContext();
  const wsId = auth?.activeWorkspace?.id;
  if (!wsId) return null;

  const db = getDb();
  const [allWebsites, suites] = await Promise.all([db.listWebsites(wsId), db.listTestSuites(wsId)]);
  const cases = await db.listTestCasesForSuites(wsId, suites.map((s) => s.id));
  // Stored test credentials never go to the browser.
  const websites = allWebsites.map((w) => ({ ...w, encrypted_credentials: null }));

  return (
    <NewTestClient
      initialWebsites={websites}
      initialSuites={suites.map((s) => ({ ...s, cases: cases.get(s.id) ?? [] }))}
    />
  );
}
