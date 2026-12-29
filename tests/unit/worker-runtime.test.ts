import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { findCachedChromiumExecutable } from "@/lib/browser/playwright-provider";

describe.skipIf(!findCachedChromiumExecutable())("under the background worker's runtime", () => {
  it("still tells a working button from a dead one", async () => {
    // Vitest compiles differently from tsx, so this has to run in its own process.
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ["--import", "tsx", "tests/fixtures/worker-run.ts"],
      { timeout: 90_000 }
    );
    const steps = JSON.parse(stdout.trim().split("\n").pop()!) as { auto: string[]; nl: string[] };
    expect(steps.auto).toContain("audit_buttons failed: Pressed 2 buttons. 1 did nothing.");
    expect(steps.auto.find((s) => s.startsWith("audit_accessibility"))).toContain("axe-core found");
    expect(steps.nl.filter((s) => s.startsWith("click ") || s.startsWith("result "))).toEqual([
      expect.stringContaining("click passed"),
      expect.stringContaining("result passed"),
    ]);
  }, 100_000);
});
