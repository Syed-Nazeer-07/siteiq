import { NextResponse } from "next/server";
import { drainQueue } from "@/lib/jobs/drain";

export const maxDuration = 300;

/** Daily safety net for monitors and stuck jobs. Vercel Cron sends CRON_SECRET. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Not authorized" }, { status: 401 });
  }
  return NextResponse.json(await drainQueue());
}
