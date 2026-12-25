import { safeFetch, type SafeResponse } from "@/lib/security/safe-fetch";
export { normalizeInputUrl } from "@/lib/url-input";

export type CheckStatus = "pass" | "warn" | "fail";

export interface CheckItem {
  id: string;
  group: "Availability" | "Links" | "Search and sharing" | "Accessibility" | "Security";
  status: CheckStatus;
  title: string;
  detail: string;
}

export interface QuickCheckResult {
  url: string;
  status: number;
  ms: number;
  score: number;
  items: CheckItem[];
}

const LINK_SAMPLE = 12;
const USER_AGENT = "SiteIQ-QuickCheck/1.0";

const attr = (tag: string, name: string): string | null => {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return match ? (match[1] ?? match[2] ?? match[3] ?? "") : null;
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? whole;
    const point = code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return point <= 0x10ffff ? String.fromCodePoint(point) : whole;
  });
}

/** Same-origin page links, de-duplicated, without fragments. */
export function internalLinks(html: string, baseUrl: string, limit = LINK_SAMPLE): string[] {
  const base = new URL(baseUrl);
  const seen = new Set<string>();
  for (const tag of html.match(/<a\s[^>]*>/gi) ?? []) {
    const href = attr(tag, "href");
    if (!href) continue;
    try {
      const link = new URL(decodeEntities(href), base);
      link.hash = "";
      if (link.origin !== base.origin || link.toString() === base.toString()) continue;
      seen.add(link.toString());
    } catch {
      continue;
    }
    if (seen.size >= limit) break;
  }
  return [...seen];
}

/** Everything that can be judged from the first response alone. */
export function inspectPage(res: Pick<SafeResponse, "status" | "finalUrl" | "redirects" | "headers" | "body" | "ms">): CheckItem[] {
  const items: CheckItem[] = [];
  const add = (group: CheckItem["group"], id: string, status: CheckStatus, title: string, detail: string) =>
    items.push({ id, group, status, title, detail });
  const html = res.body.replace(/<!--[\s\S]*?-->/g, "");
  const metas = html.match(/<meta\s[^>]*>/gi) ?? [];
  const meta = (key: string) =>
    metas.find((tag) => (attr(tag, "name") ?? attr(tag, "property"))?.toLowerCase() === key);

  add("Availability", "status", res.status < 400 ? "pass" : "fail",
    res.status < 400 ? "The page loads" : `The page returns HTTP ${res.status}`,
    res.status < 400 ? `Answered with HTTP ${res.status}.` : "Visitors see an error. Check your server or deployment logs.");
  add("Availability", "speed", res.ms < 800 ? "pass" : res.ms < 2500 ? "warn" : "fail",
    res.ms < 800 ? "Responds quickly" : "Slow to respond",
    `The first response took ${res.ms} ms.${res.ms < 800 ? "" : " Aim for under 800 ms with caching or a CDN."}`);
  if (res.redirects.length > 1) {
    add("Availability", "redirects", "warn", "Several redirects before the page",
      `${res.redirects.length} hops. Point links straight at ${res.finalUrl}.`);
  }

  const title = decodeEntities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? "");
  add("Search and sharing", "title", !title ? "fail" : title.length > 65 ? "warn" : "pass",
    !title ? "No page title" : title.length > 65 ? "Page title will be cut off" : "Has a page title",
    title ? `"${title.slice(0, 90)}"` : "Add a <title> so browser tabs and search results have a name.");
  const description = decodeEntities(attr(meta("description") ?? "", "content") ?? "");
  add("Search and sharing", "description", description ? "pass" : "warn",
    description ? "Has a meta description" : "No meta description",
    description ? `"${description.slice(0, 120)}"` : "Add one to control the text shown under your search result.");
  add("Search and sharing", "social", meta("og:image") ? "pass" : "warn",
    meta("og:image") ? "Has a link preview image" : "No link preview image",
    meta("og:image") ? "Shared links will show a picture." : "Add an og:image meta tag so shared links show a picture.");

  add("Accessibility", "viewport", meta("viewport") ? "pass" : "fail",
    meta("viewport") ? "Set up for phones" : "Not set up for phones",
    meta("viewport") ? "A viewport tag is present." : "Add a viewport meta tag, or phones will show a shrunken desktop page.");
  const lang = attr(html.match(/<html[^>]*>/i)?.[0] ?? "", "lang");
  add("Accessibility", "lang", lang ? "pass" : "warn",
    lang ? "Page language is declared" : "Page language is not declared",
    lang ? `Declared as "${lang}".` : 'Add lang="en" (or your language) to the <html> tag for screen readers.');
  const images = html.match(/<img\s[^>]*>/gi) ?? [];
  const unlabelled = images.filter((tag) => attr(tag, "alt") === null && !/\salt(\s|>|\/)/i.test(tag)).length;
  add("Accessibility", "alt", unlabelled === 0 ? "pass" : "warn",
    unlabelled === 0 ? "Images have alt text" : `${unlabelled} of ${images.length} images lack alt text`,
    unlabelled === 0 ? `Checked ${images.length} image tags.` : 'Describe each image, or use alt="" for decoration.');
  const h1 = (html.match(/<h1[\s>]/gi) ?? []).length;
  add("Accessibility", "heading", h1 === 1 ? "pass" : "warn",
    h1 === 1 ? "Has one main heading" : h1 === 0 ? "No main heading in the HTML" : `${h1} main headings`,
    h1 === 0 ? "No <h1> was sent by the server. It may be added later by JavaScript; a full test sees that." : "Screen readers use the <h1> to identify the page.");

  const secure = res.finalUrl.startsWith("https://");
  add("Security", "https", secure ? "pass" : "fail",
    secure ? "Served over HTTPS" : "Not served over HTTPS",
    secure ? "The connection is encrypted." : "Turn on HTTPS and redirect HTTP to it.");
  if (secure) {
    const hsts = res.headers["strict-transport-security"];
    add("Security", "hsts", hsts ? "pass" : "warn",
      hsts ? "Browsers are told to stay on HTTPS" : "Missing Strict-Transport-Security header",
      hsts ? "HSTS is set." : "Add the header so browsers never try plain HTTP again.");
  }
  const csp = res.headers["content-security-policy"];
  add("Security", "csp", csp ? "pass" : "warn",
    csp ? "Has a content security policy" : "No content security policy",
    csp ? "A Content-Security-Policy header is set." : "A policy limits what injected scripts can do.");
  const framing = res.headers["x-frame-options"] || String(csp ?? "").includes("frame-ancestors");
  add("Security", "framing", framing ? "pass" : "warn",
    framing ? "Protected against being framed" : "Other sites can frame this page",
    framing ? "Framing is restricted." : "Add frame-ancestors to your content security policy to block clickjacking.");

  return items;
}

export function scoreItems(items: CheckItem[]): number {
  const penalty = items.reduce((sum, i) => sum + (i.status === "fail" ? 15 : i.status === "warn" ? 4 : 0), 0);
  return Math.max(0, 100 - penalty);
}

async function findBrokenLinks(links: string[]): Promise<Array<{ url: string; status: number }>> {
  const results = await Promise.all(
    links.map(async (url) => {
      const request = (method: "HEAD" | "GET") =>
        safeFetch(url, { method, userAgent: USER_AGENT, timeoutMs: 6000, maxBytes: 2000 });
      try {
        let res = await request("HEAD");
        // Some servers reject HEAD; confirm with GET before calling a link broken.
        if (res.status >= 400) res = await request("GET");
        return { url, status: res.status };
      } catch {
        return { url, status: 0 };
      }
    })
  );
  // 401, 403 and 429 mean "not for robots", not "broken".
  return results.filter((r) => r.status === 0 || (r.status >= 400 && ![401, 403, 429].includes(r.status)));
}

export async function runQuickCheck(url: string): Promise<QuickCheckResult> {
  const res = await safeFetch(url, { userAgent: USER_AGENT, timeoutMs: 12_000 });
  const items = inspectPage(res);
  const links = res.status < 400 ? internalLinks(res.body, res.finalUrl) : [];

  if (links.length > 0) {
    const broken = await findBrokenLinks(links);
    items.push({
      id: "links",
      group: "Links",
      status: broken.length === 0 ? "pass" : "fail",
      title: broken.length === 0 ? "Sampled links all work" : `${broken.length} broken link${broken.length > 1 ? "s" : ""}`,
      detail:
        broken.length === 0
          ? `Opened ${links.length} links on your own site.`
          : broken.map((b) => `${new URL(b.url).pathname} (${b.status || "no response"})`).join(", "),
    });
  }

  return { url: res.finalUrl, status: res.status, ms: res.ms, score: scoreItems(items), items };
}
