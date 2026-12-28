import { describe, expect, it } from "vitest";
import { retryBusyBinary } from "@/lib/browser/playwright-provider";

const busy = () => new Error("browserType.launch: spawn ETXTBSY");

describe("starting the test browser", () => {
  it("tries again while the browser file is still being written", async () => {
    let calls = 0;
    const result = await retryBusyBinary(async () => {
      calls += 1;
      if (calls < 3) throw busy();
      return "started";
    }, 1);
    expect(result).toBe("started");
    expect(calls).toBe(3);
  });

  it("gives up after the last attempt, and at once for other errors", async () => {
    let calls = 0;
    await expect(retryBusyBinary(async () => { calls += 1; throw busy(); }, 1, 3)).rejects.toThrow("ETXTBSY");
    expect(calls).toBe(3);
    calls = 0;
    await expect(retryBusyBinary(async () => { calls += 1; throw new Error("no display"); }, 1)).rejects.toThrow("no display");
    expect(calls).toBe(1);
  });
});
