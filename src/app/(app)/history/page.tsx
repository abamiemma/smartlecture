import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Icon } from "@/components/icons";
import { Empty, PageHeader } from "@/components/ui";
import { db } from "@/db";
import { courses, lectureEvents, lectures, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { scopeFor } from "@/lib/lectures";
import { getSettings } from "@/lib/settings";
import { EVENT_META } from "@/lib/status";
import { dateKey, dayLabel, fmtDayShort, fmtTime, keyLabel } from "@/lib/time";

export const metadata: Metadata = { title: "Changes" };

/** What a student needs from the record: outcomes and changes, not every reminder. */
const STUDENT_TYPES = ["confirmed", "cancelled", "rescheduled", "venue_changed", "update", "reinstated", "escalated"];

const COPY = {
  student: {
    title: "Timetable changes",
    sub: "Confirmations, cancellations, moves and venue changes for your class, newest first.",
  },
  lecturer: {
    title: "Your lecture history",
    sub: "Reminders you received, how you responded, and every change to your lectures.",
  },
  admin: {
    title: "Change log",
    sub: "The audit trail: every reminder, response and edit across the timetable, with who made it.",
  },
};

export default async function HistoryPage() {
  const user = await requireUser();
  const s = await getSettings();
  const tz = s.timezone;
  const now = new Date();
  const actor = alias(users, "actor");

  const rows = await db
    .select({
      id: lectureEvents.id,
      type: lectureEvents.type,
      summary: lectureEvents.summary,
      createdAt: lectureEvents.createdAt,
      lectureId: lectureEvents.lectureId,
      code: courses.code,
      startsAt: lectures.startsAt,
      actor: actor.name,
    })
    .from(lectureEvents)
    .innerJoin(lectures, eq(lectures.id, lectureEvents.lectureId))
    .innerJoin(courses, eq(courses.id, lectures.courseId))
    .leftJoin(actor, eq(actor.id, lectureEvents.actorId))
    .where(and(scopeFor(user), user.role === "student" ? inArray(lectureEvents.type, STUDENT_TYPES) : undefined))
    .orderBy(desc(lectureEvents.createdAt), desc(lectureEvents.id))
    .limit(200);

  const days: { key: string; items: typeof rows }[] = [];
  for (const row of rows) {
    const key = dateKey(row.createdAt, tz);
    const last = days[days.length - 1];
    if (last?.key === key) last.items.push(row);
    else days.push({ key, items: [row] });
  }
  const copy = COPY[user.role];

  return (
    <>
      <PageHeader title={copy.title} sub={copy.sub} />
      {rows.length === 0 ? (
        <Empty title="Nothing recorded yet">Changes will be listed here as they happen.</Empty>
      ) : (
        <div className="grid gap-7">
          {days.map((day) => {
            const rel = dayLabel(day.items[0].createdAt, tz, now);
            const full = keyLabel(day.key);
            return (
              <section key={day.key}>
                <h2 className="eyebrow mb-2.5">{rel === full ? full : `${rel} · ${full}`}</h2>
                <ol className="card divide-y divide-line overflow-hidden">
                  {day.items.map((e) => {
                    const meta = EVENT_META[e.type] ?? EVENT_META.update;
                    return (
                      <li key={e.id}>
                        <Link
                          href={`/lectures/${e.lectureId}`}
                          className="flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-white sm:px-5"
                        >
                          <span className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-full ${meta.tone}`}>
                            <Icon name={meta.icon} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm leading-snug">
                              <span className="font-semibold">{meta.label}</span>{" "}
                              <span className="text-muted">
                                · {e.code}, {fmtDayShort(e.startsAt, tz)} {fmtTime(e.startsAt, tz)}
                              </span>
                            </span>
                            <span className="mt-0.5 block text-sm leading-snug text-muted">{e.summary}</span>
                            {user.role === "admin" && (
                              <span className="mt-1 block text-xs text-muted">By {e.actor ?? "the scheduler"}</span>
                            )}
                          </span>
                          <time className="shrink-0 pt-0.5 font-mono text-xs text-muted">{fmtTime(e.createdAt, tz)}</time>
                        </Link>
                      </li>
                    );
                  })}
                </ol>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
