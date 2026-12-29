import type { Locator, Page, Request } from "playwright";

/** How long the page is watched before the click, to learn what changes on its own. */
const BASELINE_MS = 600;
/** How long a click is given to do something. */
const SETTLE_MS = 2500;
const POLL_MS = 100;
/** A moment for the page to finish reacting, for effects that load nothing new. */
const AFTER_EFFECT_MS = 300;

interface PageState {
  url: string;
  scroll: string;
  fields: string;
  storage: string;
  popovers: number;
}

interface Recorder {
  /** For each element, the kinds of change seen on it before the click. */
  noisy: Map<Node, Set<string>>;
  armed: boolean;
  changed: boolean;
  used: string | null;
}

type ProbeWindow = Window & { __siteiqProbe?: Recorder };

/** Watches the DOM, including open shadow roots, and the calls that change nothing on screen. */
function installRecorder(): void {
  const probe: Recorder = { noisy: new Map(), armed: false, changed: false, used: null };
  (window as ProbeWindow).__siteiqProbe = probe;

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      // A background insertion into an element must not hide a different one made by the click.
      const kinds =
        record.type === "childList"
          ? [...Array.from(record.addedNodes), ...Array.from(record.removedNodes)].map(
              (node) => `${node.nodeName}.${(node as Element).getAttribute?.("class") ?? ""}`
            )
          : [record.attributeName ?? record.type];
      const usual = probe.noisy.get(record.target) ?? new Set<string>();
      probe.noisy.set(record.target, usual);
      for (const kind of kinds) {
        if (!probe.armed) usual.add(kind);
        else if (!usual.has(kind)) probe.changed = true;
      }
    }
  });
  const watch = (root: Node) => {
    observer.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
    for (const el of Array.from((root as Element | Document).querySelectorAll("*"))) {
      if (el.shadowRoot) watch(el.shadowRoot);
    }
  };
  watch(document);

  const spy = (owner: object | undefined, name: string) => {
    const target = owner as Record<string, unknown> | undefined;
    const original = target?.[name];
    if (!target || typeof original !== "function") return;
    target[name] = function (this: unknown, ...args: unknown[]) {
      if (probe.armed) probe.used = name;
      return (original as (...a: unknown[]) => unknown).apply(this, args);
    };
  };
  spy(navigator.clipboard, "writeText");
  spy(navigator.clipboard, "write");
  spy(navigator, "share");
  spy(window, "print");
  spy(Document.prototype, "execCommand");
  spy(HTMLMediaElement.prototype, "play");
}

function readState(): PageState {
  return {
    url: location.href.replace(/#$/, ""),
    scroll: `${Math.round(window.scrollX)},${Math.round(window.scrollY)}`,
    fields: Array.from(document.querySelectorAll("input, select, textarea"))
      .map((el) => `${(el as HTMLInputElement).value}:${(el as HTMLInputElement).checked}`)
      .join("|"),
    storage: JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]),
    popovers: document.querySelectorAll(":popover-open").length,
  };
}

const withoutQuery = (url: string) => url.split("?")[0]!;

/**
 * Clicks a control and reports the first visible consequence, or null when nothing happened.
 * It leans towards seeing an effect: a missed dead button is better than a false accusation.
 */
export async function clickAndObserve(page: Page, locator: Locator): Promise<string | null> {
  await locator.scrollIntoViewIfNeeded({ timeout: 5000 });
  // Hover first, so menus that open on hover are not credited to the click.
  await locator.hover({ timeout: 5000 });

  const background = new Set<string>();
  let armed = false;
  let seen: string | null = null;
  const note = (effect: string) => {
    if (armed) seen ??= effect;
  };
  /** Set once the click starts loading another page; settles when that page is in place. */
  let loading: Promise<unknown> | null = null;
  const onRequest = (req: Request) => {
    if (armed && req.isNavigationRequest() && req.frame() === page.mainFrame()) {
      loading ??= page
        .waitForEvent("framenavigated", { predicate: (frame) => frame === page.mainFrame(), timeout: 15_000 })
        .then(() => page.waitForLoadState("domcontentloaded", { timeout: 10_000 }))
        .then(() => page.waitForLoadState("networkidle", { timeout: 4000 }))
        .catch(() => {});
    }
    if (!armed) background.add(withoutQuery(req.url()));
    else if (req.resourceType() !== "ping" && !background.has(withoutQuery(req.url()))) note("sent a request");
  };
  const listeners = {
    request: onRequest,
    popup: () => note("opened a new window"),
    download: () => note("started a download"),
    dialog: (dialog: { dismiss: () => Promise<void> }) => {
      note("opened a dialog");
      void dialog.dismiss().catch(() => {});
    },
    filechooser: () => note("opened a file picker"),
    framenavigated: () => note("navigated"),
    pageerror: () => note("raised a JavaScript error"),
  };
  const emitter = page as unknown as {
    on: (event: string, listener: unknown) => void;
    off: (event: string, listener: unknown) => void;
  };
  for (const [event, listener] of Object.entries(listeners)) emitter.on(event, listener);

  try {
    await page.evaluate(installRecorder);
    await page.waitForTimeout(BASELINE_MS);
    const before = await page.evaluate(readState);
    const external = await locator.evaluate((el) => /^(mailto|tel|sms):/i.test(el.getAttribute("href") ?? ""));
    await page.evaluate(() => {
      (window as ProbeWindow).__siteiqProbe!.armed = true;
    });
    armed = true;
    try {
      await locator.click({ timeout: 5000 });
    } catch (err) {
      // click() also waits for the page it opens, so a slow page is not a failed click.
      if (!loading) throw err;
    }
    if (external) return "handed off to another app";

    const deadline = Date.now() + SETTLE_MS;
    // The next step must not run while the click is still being acted on.
    const settled = async (effect: string) => {
      if (loading) await loading;
      else await page.waitForTimeout(AFTER_EFFECT_MS);
      return effect;
    };
    do {
      await page.waitForTimeout(POLL_MS);
      if (seen) return await settled(seen);
      try {
        const probe = await page.evaluate(() => {
          const p = (window as ProbeWindow).__siteiqProbe;
          return p ? { changed: p.changed, used: p.used } : null;
        });
        if (!probe) return await settled("loaded a new page");
        if (probe.used) return await settled(`called ${probe.used}`);
        if (probe.changed) return await settled("changed the page");
        const after = await page.evaluate(readState);
        const key = (Object.keys(after) as Array<keyof PageState>).find((k) => after[k] !== before[k]);
        if (key) return await settled(`changed the ${key}`);
      } catch {
        return await settled("loaded a new page");
      }
    } while (Date.now() < deadline);
    return null;
  } finally {
    for (const [event, listener] of Object.entries(listeners)) emitter.off(event, listener);
  }
}
