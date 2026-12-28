/** Hosts where each customer gets a subdomain, so the first label is the site. */
const SHARED_HOSTS = ["vercel.app", "netlify.app", "github.io", "pages.dev", "web.app", "firebaseapp.com", "onrender.com", "herokuapp.com", "fly.dev", "azurewebsites.net"];
const GENERIC_TITLES = new Set(["home", "homepage", "home page", "welcome", "index", "untitled"]);

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", "#x27": "'", ndash: "–", mdash: "—", middot: "·" };
const decode = (text: string) =>
  text.replace(/&(#?\w+);/g, (all, name: string) => ENTITIES[name.toLowerCase()] ?? all).replace(/\s+/g, " ").trim();

const usable = (name: string | undefined) => (name && name.length >= 2 ? name.slice(0, 60).trim() : null);

/** "https://shop.acme.co.uk/x" gives "Acme"; used when the page does not name itself. */
export function nameFromAddress(address: string): string {
  const host = new URL(address).hostname.replace(/^www\./, "");
  const labels = host.split(".");
  let label = host;
  if (SHARED_HOSTS.some((suffix) => host.endsWith(`.${suffix}`))) {
    label = labels[0]!;
  } else if (labels.length > 1 && !/^\d+$/.test(labels.at(-1)!)) {
    const twoPartSuffix = labels.length > 2 && labels.at(-1)!.length === 2 && ["co", "com", "org", "net", "gov", "ac"].includes(labels.at(-2)!);
    label = labels.at(twoPartSuffix ? -3 : -2)!;
  }
  const words = label.split(/[-_]+/).filter(Boolean).join(" ");
  return words.length >= 2 ? words[0]!.toUpperCase() + words.slice(1) : host;
}

/** The name a page gives itself: its site name, or the first meaningful part of its title. */
export function nameFromHtml(html: string): string | null {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    if (!/(property|name)\s*=\s*["'](og:site_name|application-name)["']/i.test(tag)) continue;
    const content = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const name = usable(decode(content?.[1] ?? content?.[2] ?? ""));
    if (name) return name;
  }
  const title = decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  const part = title.split(/\s+[|\-–—·:]\s+|\s*\|\s*|:\s+/).find((p) => p && !GENERIC_TITLES.has(p.toLowerCase()));
  return usable(part);
}
