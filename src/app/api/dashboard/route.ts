import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { getWorkspaceDashboardData } from "@/lib/dashboard";

export async function GET(req: Request) {
  const guard = await requireApiAuth(req, { minRole: "viewer" });
  if (!guard.ok) return guard.response;

  const payload = await getWorkspaceDashboardData(guard.workspaceId);
  return NextResponse.json(payload);
}
