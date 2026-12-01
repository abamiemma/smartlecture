import Link from "next/link";
import { and, asc, desc, eq, gt, lt } from "drizzle-orm";
import { Icon } from "@/components/icons";
import { StatusLegend } from "@/components/lecture-fields";
import { DaySections, Empty, PageHeader, SectionTitle, StatusChip, statusLine } from "@/components/ui";
import { db } from "@/db";
import { classGroups, lectures, notifications } from "@/db/schema";
import { lectureSelect, type LectureView } from "@/lib/lectures";
import { getSettings } from "@/lib/settings";
import { displayStatus, NOTICE_ICON } from "@/lib/status";
import { cap, dayLabel, fmtDayLong, fmtStamp, fmtTime, untilLabel } from "@/lib/time";
import type { SessionUser } from "@/lib/types";

/** The answer to "is my next lecture on?", big enough to read while walking. */
function NextBoard({ l, tz, now, lead }: { l: LectureView; tz: string; now: Date; lead: number }) {
  const st = displayStatus(l, now);
  const cancelled = st === "cancelled";
  const until = cancelled ? null : untilLabel(l.startsAt, l.endsAt, now);
  return (
    <Link href={`/lectures/${l.id}`} className="on-board block overflow-hidden rounded-3xl bg-board text-chalk">
      <div className="p-5 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="eyebrow !text-chalk-dim">Next lecture · {dayLabel(l.startsAt, tz, now)}</p>
          <StatusChip status={st} size="lg" />
        </div>
        <div className="mt-7 flex items-end gap-4">
          <p
            className={`font-mono text-6xl leading-none font-semibold tracking-tight tabular-nums sm:text-7xl ${
              cancelled ? "text-chalk-dim line-through decoration-2" : ""
            }`}
          >
            {fmtTime(l.startsAt, tz)}
          </p>
          <p className="pb-1.5 font-mono text-sm text-chalk-dim">to {fmtTime(l.endsAt, tz)}</p>
        </div>
        <h2 className="mt-5 font-display text-2xl leading-tight font-semibold sm:text-3xl">
          {l.courseCode} <span className="font-normal text-chalk-dim">{l.courseTitle}</span>
        </h2>
        <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-[15px]">
          <div className="flex items-center gap-2">
            <dt className="text-chalk-dim">
              <Icon name="pin" />
              <span className="sr-only">Venue</span>
            </dt>
            <dd>
              {l.venueName}
              {l.venueLocation ? <span className="text-chalk-dim"> · {l.venueLocation}</span> : null}
            </dd>
          </div>
          <div className="flex items-center gap-2">
            <dt className="text-chalk-dim">
              <Icon name="user" />
              <span className="sr-only">Lecturer</span>
            </dt>
            <dd>{l.lecturerName}</dd>
          </div>
        </dl>
      </div>
      <p className="border-t border-board-line bg-board-2 px-5 py-4 text-[15px] leading-relaxed text-chalk-dim sm:px-8">
        {until && <strong className="font-semibold text-signal">{until}. </strong>}
        {statusLine(l, tz, now, lead)}
      </p>
    </Link>
  );
}

export async function StudentDashboard({ user }: { user: SessionUser }) {
  const s = await getSettings();
  const tz = s.timezone;
  const now = new Date();

  if (!user.classGroupId) {
    return (
      <>
        <PageHeader title={fmtDayLong(now, tz)} />
        <Empty title="No class group yet">
          Your account isn&apos;t linked to a class group, so there is no timetable to show. Ask the timetable office
          to add you to your class.
        </Empty>
      </>
    );
  }

  const [[group], rows, recent] = await Promise.all([
    db.select().from(classGroups).where(eq(classGroups.id, user.classGroupId)),
    lectureSelect()
      .where(
        and(
          eq(lectures.classGroupId, user.classGroupId),
          gt(lectures.endsAt, now),
          lt(lectures.startsAt, new Date(now.getTime() + 7 * 86400_000)),
        ),
      )
      .orderBy(asc(lectures.startsAt)),
    db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, user.id))
      .orderBy(desc(notifications.id))
      .limit(4),
  ]);
  const [next, ...rest] = rows;

  return (
    <>
      <PageHeader eyebrow={group?.name} title={fmtDayLong(now, tz)} />

      {next ? (
        <NextBoard l={next} tz={tz} now={now} lead={s.reminderLeadMinutes} />
      ) : (
        <Empty title="Nothing scheduled this week">
          No lectures are on your timetable for the next seven days. New ones will appear here as soon as they are
          added.
        </Empty>
      )}

      {rest.length > 0 && (
        <section className="mt-10">
          <SectionTitle aside={<Link href="/timetable" className="font-medium text-ink underline underline-offset-4">Full timetable</Link>}>
            Coming up
          </SectionTitle>
          <DaySections rows={rest} tz={tz} now={now} audience="student" />
        </section>
      )}

      {recent.length > 0 && (
        <section className="mt-10">
          <SectionTitle aside={<Link href="/notifications" className="font-medium text-ink underline underline-offset-4">All alerts</Link>}>
            Latest alerts
          </SectionTitle>
          <ul className="card divide-y divide-line overflow-hidden">
            {recent.map((n) => (
              <li key={n.id}>
                <Link
                  href={n.lectureId ? `/lectures/${n.lectureId}` : "/notifications"}
                  className="flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-white"
                >
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-idle-soft text-idle">
                    <Icon name={NOTICE_ICON[n.kind] ?? "bell"} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{n.title}</span>
                    <span className="mt-0.5 block text-xs text-muted">{cap(fmtStamp(n.createdAt, tz, now))}</span>
                  </span>
                  {!n.readAt && <span className="mt-2 size-2 shrink-0 rounded-full bg-stop" aria-label="Unread" />}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-10">
        <StatusLegend />
      </div>
    </>
  );
}
