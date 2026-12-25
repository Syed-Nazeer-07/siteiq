import { requireApiAuth } from "@/lib/auth/guards";
import { getDb } from "@/lib/db";
import { kickQueue } from "@/lib/jobs/kick";

export const maxDuration = 300;

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiAuth(req, { minRole: "viewer" });
  if (!guard.ok) return guard.response;
  const { id } = await context.params;

  const db = getDb();
  const initialRun = await db.getTestRun(guard.workspaceId, id);
  if (!initialRun) {
    return new Response("Not found", { status: 404 });
  }

  // Safety net: pick the run up again if the request that queued it was cut short.
  if (initialRun.status === "queued") kickQueue();

  const encoder = new TextEncoder();
  let cancelled = false;

  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (event: string, data: unknown) => {
        if (cancelled) return;
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
        );
      };

      let lastFingerprint = "";
      let iterations = 0;

      while (!cancelled && iterations < 1100) {
        iterations += 1;
        const [run, steps, findings, screenshots] = await Promise.all([
          db.getTestRun(guard.workspaceId, id),
          db.listExecutionSteps(guard.workspaceId, id),
          db.listFindingsForRun(guard.workspaceId, id),
          db.listScreenshotsForRun(guard.workspaceId, id),
        ]);

        if (!run) break;

        const lastStep = steps[steps.length - 1];
        const fp = `${run.status}|${run.control_signal}|${run.current_action}|${steps.length}|${
          lastStep?.status ?? ""
        }|${findings.length}|${screenshots.length}`;

        if (fp !== lastFingerprint) {
          lastFingerprint = fp;
          sendEvent("snapshot", { run, steps, findings, screenshots });
        } else if (iterations % 20 === 0) {
          controller.enqueue(encoder.encode(": keep-alive\n\n"));
        }

        if (
          run.status === "completed" ||
          run.status === "failed" ||
          run.status === "stopped" ||
          run.status === "blocked_by_captcha"
        ) {
          sendEvent("done", { status: run.status });
          break;
        }

        await new Promise((r) => setTimeout(r, 250));
      }

      if (!cancelled) {
        try {
          controller.close();
        } catch {
          // Ignore already closed
        }
      }
    },
    cancel() {
      cancelled = true;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
