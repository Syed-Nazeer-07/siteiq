import { describe, expect, it } from "vitest";
import { launchIsolatedBrowser, serverlessArgs } from "@/lib/browser/playwright-provider";

describe("the browser used on the server", () => {
  it("does not ask for software OpenGL, and keeps WebGL available", async () => {
    const { default: serverless } = await import("@sparticuz/chromium");
    const args = serverlessArgs(serverless.args);
    expect(args.filter((arg) => /^--use-(gl|angle)=/.test(arg))).toEqual([]);
    expect(args).toContain("--enable-unsafe-swiftshader");
  });

  // The server's browser is a Linux x64 program, so this runs in CI and on x64 Linux only.
  it.runIf(process.platform === "linux" && process.arch === "x64")(
    "takes screenshots of an animated page quickly",
    async () => {
      const before = process.env.VERCEL;
      process.env.VERCEL = "1";
      try {
        const browser = await launchIsolatedBrowser();
        try {
          const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
          await page.setContent(
            "<style>@keyframes spin{to{transform:rotate(1turn)}}div{width:600px;height:600px;background:#0b6468;filter:blur(60px);animation:spin 2s linear infinite}</style><div></div><canvas></canvas>"
          );
          expect(await page.evaluate(() => Boolean(document.querySelector("canvas")?.getContext("webgl")))).toBe(true);
          for (let i = 0; i < 3; i++) {
            expect((await page.screenshot({ type: "jpeg", timeout: 5000 })).length).toBeGreaterThan(1000);
          }
        } finally {
          await browser.close();
        }
      } finally {
        if (before === undefined) delete process.env.VERCEL;
        else process.env.VERCEL = before;
      }
    },
    90000
  );
});
