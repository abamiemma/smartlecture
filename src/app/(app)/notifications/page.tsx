import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { EnableAlerts, MarkSeen } from "@/components/client";
import { Icon } from "@/components/icons";
import { Empty, PageHeader } from "@/components/ui";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { NOTICE_ICON } from "@/lib/status";
import { cap, fmtStamp } from "@/lib/time";

export const metadata: Metadata = { title: "Alerts" };

const TONE: Record<string, string> = {
  confirmed: "bg-ok-soft text-ok",
  cancelled: "bg-stop-soft text-stop",
  rescheduled: "bg-move-soft text-move",
  proposal: "bg-move-soft text-move",
  venue_changed: "bg-place-soft text-place",
  confirm_request: "bg-wait-soft text-wait",
  escalation: "bg-wait-soft text-wait",
};

export default async function NotificationsPage() {
  const user = await requireUser();
  const s = await getSettings();
  const now = new Date();
  const rows = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, user.id))
    .orderBy(desc(notifications.id))
    .limit(150);
  const unread = rows.filter((n) => !n.readAt).length;

  return (
    <>
      <PageHeader
        eyebrow={unread ? `${unread} new` : "All caught up"}
        title="Alerts"
        sub="Every reminder and change sent to you, newest first. Nothing is lost if you were offline when it arrived."
      />
      <EnableAlerts />
      {unread > 0 && <MarkSeen />}

      {rows.length === 0 ? (
        <Empty title="No alerts yet">
          Reminders, confirmations, cancellations and announcements will be kept here as they arrive.
        </Empty>
      ) : (
        <ul className="card divide-y divide-line overflow-hidden">
          {rows.map((n) => {
            const body = (
              <>
                <span className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-full ${TONE[n.kind] ?? "bg-idle-soft text-idle"}`}>
                  <Icon name={NOTICE_ICON[n.kind] ?? "bell"} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-start justify-between gap-3">
                    <span className="text-[15px] leading-snug font-semibold">{n.title}</span>
                    {!n.readAt && (
                      <span className="mt-1 shrink-0 rounded-full bg-stop px-2 py-0.5 text-[11px] font-semibold text-white">
                        New
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block text-sm leading-relaxed whitespace-pre-line text-muted">{n.body}</span>
                  <span className="mt-1.5 block font-mono text-xs text-muted">{cap(fmtStamp(n.createdAt, s.timezone, now))}</span>
                </span>
              </>
            );
            return (
              <li key={n.id} className={n.readAt ? "" : "bg-white"}>
                {n.lectureId ? (
                  <Link href={`/lectures/${n.lectureId}`} className="flex items-start gap-3 px-4 py-4 transition-colors hover:bg-white sm:px-5">
                    {body}
                  </Link>
                ) : (
                  <div className="flex items-start gap-3 px-4 py-4 sm:px-5">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
