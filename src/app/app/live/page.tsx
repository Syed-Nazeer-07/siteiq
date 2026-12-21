import Link from "next/link";
import { Radio } from "lucide-react";
import { EmptyState, Panel, StatusBadge } from "@/components/ui/primitives";
import { getAuthContext } from "@/lib/auth/session";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function LiveIndexPage() {
  const auth = await getAuthContext();
  const wsId = auth?.activeWorkspace?.id;
  const runs = wsId ? (await getDb().listTestRuns(wsId, { limit: 15 })).items : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Live Execution</h1>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Select an active or recent run to inspect real-time Playwright screenshots, cursor positions, and step logs.
        </p>
      </div>

      {runs.length === 0 ? (
        <EmptyState
          icon={<Radio className="h-5 w-5" />}
          title="No test runs available"
          description="Launch an automated or natural-language test run to inspect live screenshot execution."
          action={
            <Link
              href="/app/testing"
              className="inline-flex h-9 items-center rounded-md bg-[var(--accent)] px-4 text-xs font-medium text-white"
            >
              Start a Test Run
            </Link>
          }
        />
      ) : (
        <Panel className="divide-y divide-[var(--border)]">
          {runs.map((run) => (
            <Link
              key={run.id}
              href={`/app/live/${run.id}`}
              className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 hover:bg-[var(--bg-subtle)]"
            >
              <div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={run.status} />
                  <span className="font-mono text-xs uppercase text-[var(--text-subtle)]">
                    {run.mode}
                  </span>
                </div>
                <div className="mt-1 font-mono text-xs">{run.target_url}</div>
                <div className="mt-0.5 text-xs text-[var(--text-muted)]">{run.current_action}</div>
              </div>
              <div className="text-right font-mono text-xs">
                <div>{run.health_score !== null ? `${run.health_score}/100` : "—"}</div>
                <div className="text-[11px] text-[var(--text-subtle)]">
                  {new Date(run.created_at).toLocaleString()}
                </div>
              </div>
            </Link>
          ))}
        </Panel>
      )}
    </div>
  );
}
