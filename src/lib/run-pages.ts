import type { ExecutionStepRecord } from "@/lib/db/types";

export interface SeenPage {
  url: string;
  label: string;
  screenshotId: string;
}

const label = (url: string) => {
  const last = new URL(url).pathname.split("/").filter(Boolean).pop();
  if (!last) return "Home";
  return decodeURIComponent(last).replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase());
};

/** The pages a test has a desktop screenshot of, in the order it first saw them. */
export function pagesSeen(steps: ExecutionStepRecord[]): { pages: SeenPage[]; screenshots: number } {
  const pages = new Map<string, SeenPage>();
  let screenshots = 0;
  for (const step of steps) {
    if (!step.screenshot_id) continue;
    screenshots++;
    const url = step.meta_json?.url;
    if (!url || step.viewport_width < 1000 || !/^https?:/.test(url) || !URL.canParse(url)) continue;
    const key = url.replace(/#.*$/, "");
    // The later shot of a page wins: the first one can catch it still loading.
    pages.set(key, { url: key, label: label(key), screenshotId: step.screenshot_id });
  }
  return { pages: [...pages.values()], screenshots };
}
