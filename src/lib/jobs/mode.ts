/** A separate `npm run worker` process owns the queue when SITEIQ_EXECUTION=worker. */
export function runsInline(): boolean {
  return process.env.SITEIQ_EXECUTION !== "worker";
}
