import type { ReportRecord } from "@/lib/db";
import { toSafeCsv } from "@/lib/security/csv-safe";
import type { CompiledReportPayload } from "./compiler";

export function generateReportCsv(report: ReportRecord): string {
  const payload = report.payload_json as unknown as CompiledReportPayload;
  const headers = [
    "RecordType",
    "ID",
    "Severity_Or_Status",
    "Category_Or_Mode",
    "Title_Or_Target",
    "Detail_Or_URL",
    "Timestamp_Or_Score",
  ];

  const rows: Array<Array<unknown>> = [];

  for (const r of payload?.runHistory ?? []) {
    rows.push(["TEST_RUN", r.id, r.status, r.mode, r.targetUrl, "", r.healthScore ?? ""]);
  }

  for (const f of payload?.topFindings ?? []) {
    rows.push(["FINDING", f.id, f.severity, f.category, f.title, f.pageUrl, f.aiFix ?? ""]);
  }

  for (const c of payload?.competitorChanges ?? []) {
    rows.push([
      "COMPETITOR_CHANGE",
      c.id,
      c.severity,
      c.category,
      c.title,
      c.summary,
      c.detectedAt,
    ]);
  }

  if (rows.length === 0) {
    rows.push(["SUMMARY", report.id, report.report_type, "report", report.title, report.ai_executive_summary, report.created_at]);
  }

  return toSafeCsv(headers, rows);
}
