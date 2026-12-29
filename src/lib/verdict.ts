export type Verdict = "passed" | "failed" | "incomplete";

/**
 * What a finished run can honestly claim. Page audits are judged by how severe their
 * findings are; every other step that failed fails the run. Anything left untested
 * keeps it from passing.
 */
export function runVerdict(
  steps: Array<{ action: string; status: string }>,
  severities: string[],
  leftOut = false
): Verdict {
  const failedStep = steps.some((s) => s.status === "failed" && !s.action.startsWith("audit_"));
  if (failedStep || severities.some((s) => s === "critical" || s === "high")) return "failed";
  return leftOut || steps.some((s) => s.status === "skipped") ? "incomplete" : "passed";
}

/** The word to show for a run: its verdict once it has finished, otherwise where it is. */
export function runOutcome(run: { status: string; metrics_json?: { verdict?: Verdict } | null }): string {
  return run.status === "completed" ? (run.metrics_json?.verdict ?? run.status) : run.status;
}
