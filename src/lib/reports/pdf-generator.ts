import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { ReportRecord } from "@/lib/db";
import type { CompiledReportPayload } from "./compiler";

function cleanAscii(text: string): string {
  // Helvetica WinAnsi safe sanitization
  return text.replace(/[^\x20-\x7E]/g, " ");
}

function wrapText(text: string, maxChars: number): string[] {
  const words = cleanAscii(text).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    if ((line + " " + w).trim().length > maxChars) {
      if (line) lines.push(line);
      line = w;
    } else {
      line = (line + " " + w).trim();
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function generateReportPdfBuffer(report: ReportRecord): Promise<Buffer> {
  const payload = report.payload_json as unknown as CompiledReportPayload;
  const doc = await PDFDocument.create();
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  let page = doc.addPage([612, 792]);
  let y = 740;
  const marginX = 48;

  const ensureSpace = (needed: number) => {
    if (y - needed < 56) {
      page = doc.addPage([612, 792]);
      y = 740;
    }
  };

  const drawText = (text: string, size = 10, bold = false, color = rgb(0.1, 0.12, 0.16)) => {
    ensureSpace(size + 6);
    page.drawText(cleanAscii(text), {
      x: marginX,
      y,
      size,
      font: bold ? fontBold : fontRegular,
      color,
    });
    y -= size + 5;
  };

  // Header
  drawText("SITEIQ INTELLIGENCE REPORT", 9, true, rgb(0.14, 0.39, 0.92));
  drawText(report.title, 18, true, rgb(0.06, 0.09, 0.14));
  drawText(
    `Type: ${report.report_type.toUpperCase()}  |  Generated: ${new Date(
      report.created_at
    ).toISOString()}`,
    9,
    false,
    rgb(0.38, 0.43, 0.5)
  );
  y -= 8;

  // Executive Summary
  drawText("Executive Summary", 12, true);
  for (const line of wrapText(report.ai_executive_summary, 90)) {
    drawText(line, 10);
  }
  y -= 8;

  // Overview Metrics
  const ov = payload?.overview;
  if (ov) {
    drawText("Key Metrics", 12, true);
    drawText(
      `Test Runs: ${ov.totalRuns}  |  Pass Rate: ${
        ov.passRatePct !== null ? `${ov.passRatePct}%` : "N/A"
      }  |  Avg Health Score: ${ov.avgHealthScore !== null ? `${ov.avgHealthScore}/100` : "N/A"}`,
      10
    );
    drawText(
      `Findings: ${ov.totalFindings} total (${ov.criticalFindings} critical, ${ov.highFindings} high, ${ov.mediumFindings} medium, ${ov.lowFindings} low)`,
      10
    );
    drawText(
      `Monitoring Checks: ${ov.monitoringChecks}  |  Uptime: ${
        ov.uptimePct !== null ? `${ov.uptimePct}%` : "N/A"
      }  |  Competitor Changes: ${ov.competitorChangesCount}`,
      10
    );
    y -= 8;
  }

  // Performance
  if (payload?.performanceSummary) {
    const p = payload.performanceSummary;
    drawText("Performance Benchmarks", 12, true);
    drawText(
      `Avg TTFB: ${p.avgTtfbMs ?? "N/A"} ms  |  Avg DOMContentLoaded: ${
        p.avgDomContentLoadedMs ?? "N/A"
      } ms  |  Avg Load: ${p.avgLoadEventMs ?? "N/A"} ms`,
      10
    );
    y -= 8;
  }

  // Findings
  if (payload?.topFindings?.length) {
    drawText("Critical & Prioritized Findings", 12, true);
    for (const f of payload.topFindings.slice(0, 15)) {
      for (const line of wrapText(
        `[${f.severity.toUpperCase()}] (${f.category}) ${f.title} - ${f.pageUrl}`,
        92
      )) {
        drawText(line, 9);
      }
      if (f.aiFix) {
        for (const fixLine of wrapText(`  Fix: ${f.aiFix}`, 90)) {
          drawText(fixLine, 8.5, false, rgb(0.32, 0.36, 0.42));
        }
      }
    }
    y -= 8;
  }

  // Competitor Changes
  if (payload?.competitorChanges?.length) {
    drawText("Competitor Intelligence Changes", 12, true);
    for (const c of payload.competitorChanges.slice(0, 10)) {
      for (const line of wrapText(`[${c.category.toUpperCase()}] ${c.title}: ${c.summary}`, 92)) {
        drawText(line, 9);
      }
    }
    y -= 8;
  }

  // Recommended Actions
  if (payload?.recommendedActions?.length) {
    drawText("Recommended Next Actions", 12, true);
    for (const action of payload.recommendedActions) {
      for (const line of wrapText(`- ${action}`, 90)) {
        drawText(line, 9.5);
      }
    }
  }

  const bytes = await doc.save();
  return Buffer.from(bytes);
}
