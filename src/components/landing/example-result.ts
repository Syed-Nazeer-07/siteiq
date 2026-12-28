import type { QuickCheckResult } from "@/lib/quick-check";

/** A recorded free check of a real page, shown before the visitor runs one. */
export const EXAMPLE_RESULT: QuickCheckResult = {
  url: "https://companio7.vercel.app/",
  status: 200,
  ms: 39,
  score: 92,
  items: [
    { id: "status", group: "Availability", status: "pass", title: "The page loads", detail: "Answered with HTTP 200." },
    { id: "speed", group: "Availability", status: "pass", title: "Responds quickly", detail: "The first response took 39 ms." },
    { id: "title", group: "Search and sharing", status: "pass", title: "Has a page title", detail: '"Companio — Just ask your PC"' },
    { id: "description", group: "Search and sharing", status: "pass", title: "Has a meta description", detail: "Search results have a summary to show." },
    { id: "social", group: "Search and sharing", status: "pass", title: "Has a link preview image", detail: "Shared links will show a picture." },
    { id: "viewport", group: "Accessibility", status: "pass", title: "Set up for phones", detail: "A viewport tag is present." },
    { id: "lang", group: "Accessibility", status: "pass", title: "Page language is declared", detail: 'Declared as "en".' },
    { id: "alt", group: "Accessibility", status: "pass", title: "Images have alt text", detail: "Checked 3 image tags." },
    { id: "heading", group: "Accessibility", status: "pass", title: "Has one main heading", detail: "Screen readers use the <h1> to identify the page." },
    { id: "https", group: "Security", status: "pass", title: "Served over HTTPS", detail: "The connection is encrypted." },
    { id: "hsts", group: "Security", status: "pass", title: "Browsers stay on HTTPS", detail: "HSTS is set." },
    { id: "csp", group: "Security", status: "warn", title: "No content security policy", detail: "A policy limits what injected scripts can do." },
    { id: "framing", group: "Security", status: "warn", title: "Other sites can frame this page", detail: "Add frame-ancestors to your content security policy to block clickjacking." },
  ],
};
