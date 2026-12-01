import { timingSafeEqual } from "node:crypto";
import { runTick } from "@/lib/scheduler";

export const dynamic = "force-dynamic";

/**
 * Runs one scheduler tick. Only needed on hosts without a long-lived server
 * process (serverless): point an external cron at this URL once a minute with
 * the header `Authorization: Bearer $CRON_SECRET`. Disabled unless CRON_SECRET is set.
 */
async function handle(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "not found" }, { status: 404 });
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    return Response.json({ ok: true, ...(await runTick()) });
  } catch (err) {
    console.error("[cron] tick failed", err);
    return Response.json({ ok: false }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
