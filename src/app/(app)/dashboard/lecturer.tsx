import Link from "next/link";
import { and, asc, eq, gt, lt } from "drizzle-orm";
import { Icon } from "@/components/icons";
import { RespondPanel } from "@/components/respond";
import { DaySections, Empty, PageHeader, SectionTitle, StatusChip } from "@/components/ui";
import { db } from "@/db";
import { classGroups, courses, lectures } from "@/db/schema";
import { lectureSelect } from "@/lib/lectures";
import { getSettings } from "@/lib/settings";
import { displayStatus } from "@/lib/status";
import { dateKey, dayLabel, fmtDayLong, fmtTime, untilLabel } from "@/lib/time";
import type { SessionUser } from "@/lib/types";

export async function LecturerDashboard({ user }: { user: SessionUser }) {
  const s = await getSettings();
  const tz = s.timezone;
  const now = new Date();

  const [rows, teaching] = await Promise.all([
    lectureSelect()
      .where(
        and(
          eq(lectures.lecturerId, user.id),
          gt(lectures.endsAt, now),
          lt(lectures.startsAt, new Date(now.getTime() + 7 * 86400_000)),
        ),
      )
      .orderBy(asc(lectures.startsAt)),
    db
      .selectDistinct({ code: courses.code, title: courses.title, group: classGroups.name })
      .from(lectures)
      .innerJoin(courses, eq(courses.id, lectures.courseId))
      .innerJoin(classGroups, eq(classGroups.id, lectures.classGroupId))
      .where(and(eq(lectures.lecturerId, user.id), gt(lectures.endsAt, now)))
      .orderBy(asc(courses.code)),
  ]);

  // Anything awaiting an answer, plus unconfirmed lectures in the next 24 hours (confirming early is welcome).
  const needs = rows.filter(
    (l) =>
      l.status !== "cancelled" &&
      !l.lecturerConfirmedAt &&
      (l.status === "awaiting" || l.startsAt.getTime() - now.getTime() < 24 * 3600_000),
  );
  const others = rows.filter((l) => !needs.includes(l));

  return (
    <>
      <PageHeader
        eyebrow={fmtDayLong(now, tz)}
        title={needs.length ? "Your students are waiting to hear from you" : "You're up to date"}
        sub={
          needs.length
            ? `Confirm each lecture below, or say you can't attend. Reminders go out ${s.reminderLeadMinutes} minutes before the start, but you can answer earlier.`
            : `Nothing needs a response right now. You'll be asked to confirm each lecture ${s.reminderLeadMinutes} minutes before it starts.`
        }
      />

      {needs.length > 0 && (
        <section className="grid gap-4">
          {needs.map((l) => {
            const waiting = l.status === "awaiting";
            const until = untilLabel(l.startsAt, l.endsAt, now);
            return (
              <article key={l.id} className={`card overflow-hidden ${waiting ? "border-wait" : ""}`}>
                <div className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <p className="eyebrow">
                      {dayLabel(l.startsAt, tz, now)}
                      {until ? ` · ${until}` : ""}
                    </p>
                    <StatusChip status={displayStatus(l, now)} />
                  </div>
                  <p className="mt-3 font-mono text-4xl leading-none font-semibold tabular-nums">
                    {fmtTime(l.startsAt, tz)}
                    <span className="ml-3 text-sm font-normal text-muted">to {fmtTime(l.endsAt, tz)}</span>
                  </p>
                  <h2 className="mt-3 font-display text-xl leading-snug font-semibold">
                    <Link href={`/lectures/${l.id}`} className="hover:underline">
                      {l.courseCode} <span className="font-normal text-muted">{l.courseTitle}</span>
                    </Link>
                  </h2>
                  <p className="mt-1 text-sm text-muted">
                    {l.venueName} · {l.groupName}
                  </p>
                  {waiting && (
                    <p className="mt-3 flex items-start gap-2 text-sm font-medium text-wait">
                      <Icon name="clock" className="mt-0.5 size-4" />
                      The class has been told this lecture is awaiting your confirmation
                      {l.escalatedAt ? ", and the timetable office has been alerted." : "."}
                    </p>
                  )}
                </div>
                <div className="border-t border-line bg-white/60 p-5">
                  <RespondPanel l={l} today={dateKey(now, tz)} />
                </div>
              </article>
            );
          })}
        </section>
      )}

      <section className="mt-10">
        <SectionTitle aside={<Link href="/timetable" className="font-medium text-ink underline underline-offset-4">Full timetable</Link>}>
          Next seven days
        </SectionTitle>
        {others.length ? (
          <DaySections rows={others} tz={tz} now={now} audience="lecturer" />
        ) : (
          <Empty title={rows.length ? "Everything else is listed above" : "No lectures in the next seven days"}>
            {rows.length
              ? "There are no other lectures on your timetable this week."
              : "When the timetable office assigns you a lecture, it will appear here."}
          </Empty>
        )}
      </section>

      {teaching.length > 0 && (
        <section className="mt-10">
          <SectionTitle>Courses assigned to you</SectionTitle>
          <ul className="grid gap-3 sm:grid-cols-2">
            {teaching.map((c) => (
              <li key={`${c.code}-${c.group}`} className="card px-4 py-3.5">
                <p className="leading-snug">
                  <span className="font-display font-semibold">{c.code}</span> <span className="text-muted">{c.title}</span>
                </p>
                <p className="mt-1 text-sm text-muted">{c.group}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
