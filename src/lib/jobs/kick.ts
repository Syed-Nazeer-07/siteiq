import { after } from "next/server";
import { drainQueue, runsInline } from "./drain";

/** Starts queued work once the response has been sent. */
export function kickQueue(): void {
  if (!runsInline()) return;
  after(async () => {
    try {
      await drainQueue();
    } catch (err) {
      console.error("[jobs] Queue drain failed:", err);
    }
  });
}
