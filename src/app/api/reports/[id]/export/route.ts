import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";
import { generateReportCsv } from "@/lib/reports/csv-generator";
import { generateReportPdfBuffer } from "@/lib/reports/pdf-generator";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiAuth(req, { minRole: "viewer" });
  if (!guard.ok) return guard.response;
  const { id } = await context.params;
  const { searchParams } = new URL(req.url);
  const format = (searchParams.get("format") ?? "pdf").toLowerCase();

  const report = await getDb().getReport(guard.workspaceId, id);
  if (!report) return NextResponse.json({ error: "Report not found" }, { status: 404 });

  const safeSlug = report.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "report";

  if (format === "csv") {
    const csv = generateReportCsv(report);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="siteiq-${safeSlug}.csv"`,
      },
    });
  }

  const pdfBuffer = await generateReportPdfBuffer(report);
  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="siteiq-${safeSlug}.pdf"`,
    },
  });
}
