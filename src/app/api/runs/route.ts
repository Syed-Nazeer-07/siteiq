import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";
import { checkDestructiveInstruction } from "@/lib/security/action-guard";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { kickQueue } from "@/lib/jobs/kick";

const CreateRunSchema = z.object({
  websiteId: z.string().min(1),
  suiteId: z.string().optional().nullable(),
  mode: z.enum(["auto", "nl", "custom"]).default("auto"),
  nlPrompt: z.string().max(2000).optional().nullable(),
  timeoutMs: z.number().int().min(5000).max(300000).optional(),
  maxRetries: z.number().int().min(0).max(3).optional(),
});

export const maxDuration = 300;

export async function GET(req: Request) {
  const guard = await requireApiAuth(req, { minRole: "viewer" });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const websiteId = searchParams.get("websiteId") ?? undefined;
  const status = searchParams.get("status") ?? undefined;
  const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") ?? 25)));
  const offset = Math.max(0, Number(searchParams.get("offset") ?? 0));

  const res = await getDb().listTestRuns(guard.workspaceId, {
    websiteId,
    status,
    limit,
    offset,
  });
  return NextResponse.json(res);
}

export async function POST(req: Request) {
  const guard = await requireApiAuth(req, { minRole: "member" });
  if (!guard.ok) return guard.response;

  const rl = await checkRateLimit(`run:${guard.workspaceId}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Rate limit exceeded. Retry after ${rl.retryAfterSeconds}s.` },
      {
        status: 429,
        headers: {
          "Retry-After": String(rl.retryAfterSeconds),
          "X-RateLimit-Remaining": "0",
        },
      }
    );
  }

  let body: z.infer<typeof CreateRunSchema>;
  try {
    body = CreateRunSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid test run payload" }, { status: 400 });
  }

  if (body.mode === "nl") {
    if (!body.nlPrompt || body.nlPrompt.trim().length < 4) {
      return NextResponse.json(
        { error: "Natural-language instructions are required in nl mode." },
        { status: 400 }
      );
    }
    const safety = checkDestructiveInstruction(body.nlPrompt);
    if (safety.blocked) {
      return NextResponse.json({ error: safety.reason }, { status: 400 });
    }
  }

  const db = getDb();
  const periodKey = new Date().toISOString().slice(0, 7);
  const [website, quota, prevRun] = await Promise.all([
    db.getWebsite(guard.workspaceId, body.websiteId),
    db.getOrCreateQuota(guard.workspaceId, periodKey),
    db.getPreviousCompletedRun(guard.workspaceId, body.websiteId, ""),
  ]);
  if (!website) {
    return NextResponse.json({ error: "Website not found in workspace" }, { status: 404 });
  }
  if (body.suiteId) {
    const suite = await db.getTestSuite(guard.workspaceId, body.suiteId);
    if (suite?.website_id !== website.id) {
      return NextResponse.json({ error: "Saved test set not found for this website" }, { status: 404 });
    }
  }
  if (quota.runs_used >= quota.runs_limit) {
    return NextResponse.json(
      { error: `Monthly test run quota (${quota.runs_limit}) exceeded for this workspace.` },
      { status: 429 }
    );
  }

  const run = await db.createTestRun({
    workspace_id: guard.workspaceId,
    project_id: website.project_id,
    website_id: website.id,
    suite_id: body.suiteId ?? null,
    triggered_by: guard.auth.user.id,
    mode: body.mode,
    nl_prompt: body.nlPrompt ?? null,
    target_url: website.url,
    provider: process.env.SITEIQ_BROWSER_PROVIDER ?? "playwright",
    regression_from_run_id: prevRun?.id ?? null,
    timeout_ms: body.timeoutMs,
    max_retries: body.maxRetries,
  });

  await Promise.all([
    db.incrementQuotaUsage(guard.workspaceId, periodKey, "runs_used"),
    db.createAuditLog({
      workspace_id: guard.workspaceId,
      user_id: guard.auth.user.id,
      action: "test_run.queued",
      resource_type: "test_run",
      resource_id: run.id,
      metadata_json: { mode: run.mode, targetUrl: run.target_url },
    }),
  ]);

  kickQueue();
  return NextResponse.json({ run }, { status: 201 });
}
