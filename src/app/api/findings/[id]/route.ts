import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";

const PatchFindingSchema = z.object({
  status: z.enum(["open", "resolved", "ignored"]),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiAuth(req, { minRole: "member" });
  if (!guard.ok) return guard.response;
  const { id } = await context.params;

  let body: z.infer<typeof PatchFindingSchema>;
  try {
    body = PatchFindingSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  }

  const updated = await getDb().updateFinding(guard.workspaceId, id, { status: body.status });
  if (!updated) return NextResponse.json({ error: "Finding not found" }, { status: 404 });
  return NextResponse.json({ finding: updated });
}
