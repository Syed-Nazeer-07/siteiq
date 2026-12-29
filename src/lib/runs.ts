import type { RunStatus } from "@/lib/db/types";

export interface DockRun {
  id: string;
  status: RunStatus;
  /** The verdict once finished, otherwise the status. */
  outcome: string;
  url: string;
  action: string;
  screenshotId: string | null;
  issues: number;
}

export const isActiveRun = (status: string) => status === "queued" || status === "running" || status === "paused";
