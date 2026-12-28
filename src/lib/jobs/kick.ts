import { after } from "next/server";
import { drainQueue } from "./drain";
import { runsInline } from "./mode";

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
