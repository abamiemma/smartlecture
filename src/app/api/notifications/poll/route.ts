import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { tickIfStale } from "@/lib/scheduler";

export const dynamic = "force-dynamic";

/** Unread count and newest alert for the signed-in user. Polled by open pages. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "unauthenticated" }, { status: 401 });

  // Safety net: if the in-process timer is not running on this host, open pages keep reminders flowing.
  await tickIfStale();

  const [[{ unread }], [latest]] = await Promise.all([
    db
      .select({ unread: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt))),
    db
      .select({
        id: notifications.id,
        title: notifications.title,
        body: notifications.body,
        lectureId: notifications.lectureId,
      })
      .from(notifications)
      .where(eq(notifications.userId, user.id))
      .orderBy(desc(notifications.id))
      .limit(1),
  ]);
  return Response.json({ unread, latest: latest ?? null }, { headers: { "Cache-Control": "no-store" } });
}
