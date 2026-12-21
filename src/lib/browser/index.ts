import { PlaywrightBrowserProvider } from "./playwright-provider";
import type { BrowserExecutionProvider } from "./provider";
import { TinyFishBrowserProvider } from "./tinyfish-provider";

export function getBrowserProvider(preferred?: string): BrowserExecutionProvider {
  const mode = (preferred ?? process.env.SITEIQ_BROWSER_PROVIDER ?? "playwright").toLowerCase();
  if (mode === "tinyfish") {
    return new TinyFishBrowserProvider();
  }
  return new PlaywrightBrowserProvider();
}

export * from "./provider";
export { compileNaturalLanguageTest } from "./nl-compiler";
