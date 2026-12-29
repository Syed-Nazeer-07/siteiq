import type { ExecutionStepRecord, FindingRecord } from "@/lib/db/types";

export interface ReportData {
  url: string;
  outcome: string;
  notes: string[];
  findings: FindingRecord[];
  steps: ExecutionStepRecord[];
  /** Screenshot id to a data: URL. */
  images: Map<string, string>;
  specFile: string | null;
}

/** Everything in the report can come from the tested site, so all of it goes through this. */
const esc = (value: string) =>
  value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const ORDER = ["critical", "high", "medium", "low", "info"];

/** One self-contained page: no scripts, nothing loaded from anywhere else. */
export function renderReport(data: ReportData): string {
  const findings = [...data.findings].sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity));
  const problems = findings.map((f) => {
    const image = f.screenshot_id ? data.images.get(f.screenshot_id) : undefined;
    return (
      `<li><b class="${esc(f.severity)}">${esc(f.severity)}</b> ${esc(f.title)}` +
      `<p>${esc(f.description)}</p><p class="quiet">${esc(f.page_url)}</p>` +
      (image ? `<img alt="Screenshot of the problem" src="${image}">` : "") +
      `</li>`
    );
  });
  const steps = data.steps.map(
    (s) => `<li><b class="${esc(s.status)}">${esc(s.status)}</b> ${esc(s.action.replace(/_/g, " "))}: ${esc(s.detail)}</li>`
  );

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width">
<title>SiteIQ report: ${esc(data.url)}</title>
<style>
body{font:16px/1.5 system-ui,sans-serif;max-width:52rem;margin:2rem auto;padding:0 1rem;color:#12262a}
li{margin:.6rem 0;overflow-wrap:anywhere}p{margin:.25rem 0}img{max-width:100%;border:1px solid #ccd}
b{text-transform:capitalize}.critical,.high,.failed{color:#b42318}.medium,.skipped{color:#8a5300}.quiet{color:#566}
</style>
</head>
<body>
<h1>${esc(data.outcome)}</h1>
<p>${esc(data.url)}</p>
${data.notes.map((note) => `<p><strong>${esc(note)}</strong></p>`).join("\n")}
${data.specFile ? `<p>A Playwright test for these problems is in ${esc(data.specFile)}.</p>` : ""}
<h2>${findings.length === 1 ? "1 problem" : `${findings.length} problems`}</h2>
<ul>${problems.join("\n")}</ul>
<h2>What was done</h2>
<ol>${steps.join("\n")}</ol>
</body>
</html>
`;
}
