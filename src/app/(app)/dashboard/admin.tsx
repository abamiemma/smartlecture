import Link from "next/link";
import { and, asc, eq, gt, gte, lt, sql } from "drizzle-orm";
import { ActionForm, SubmitButton } from "@/components/client";
import { Icon } from "@/components/icons";
import { Empty, LectureList, PageHeader, SectionTitle } from "@/components/ui";
import { db } from "@/db";
import { classGroups, courses, lectures, users, venues } from "@/db/schema";
import { lectureSelect } from "@/lib/lectures";
import { getSettings } from "@/lib/settings";
import { displayStatus } from "@/lib/status";
import { addDays, dateKey, fmtDayLong, fmtDayShort, fmtTime, startOfDay, untilLabel } from "@/lib/time";

export async function AdminDashboard() {
  const s = await getSettings();
  const tz = s.timezone;
  const now = new Date();
  const todayKey = dateKey(now, tz);

  const [today, unresolved, proposals, [catalogueCounts], [lecturerCount], [lectureTotal]] = await Promise.all([
    lectureSelect()
      .where(
        and(gte(lectures.startsAt, startOfDay(todayKey, tz)), lt(lectures.startsAt, startOfDay(addDays(todayKey, 1), tz))),
      )
      .orderBy(asc(lectures.startsAt)),
    lectureSelect()
      .where(and(eq(lectures.status, "awaiting"), gt(lectures.endsAt, now)))
      .orderBy(asc(lectures.startsAt)),
    lectureSelect().where(eq(lectures.proposalStatus, "pending")).orderBy(asc(lectures.proposedStartsAt)),
    db.select({
      courses: sql<number>`(select count(*)::int from ${courses})`,
      venues: sql<number>`(select count(*)::int from ${venues})`,
      groups: sql<number>`(select count(*)::int from ${classGroups})`,
    }).from(sql`(select 1) as _`),
    db.select({ n: sql<number>`count(*)::int` }).from(users).where(and(eq(users.role, "lecturer"), eq(users.active, true))),
    db.select({ n: sql<number>`count(*)::int` }).from(lectures),
  ]);
  const catalogueReady = catalogueCounts.courses > 0 && catalogueCounts.venues > 0 && catalogueCounts.groups > 0;
  const setupIncomplete = !catalogueReady || lecturerCount.n === 0 || lectureTotal.n === 0;

  const count = (...statuses: string[]) => today.filter((l) => statuses.includes(displayStatus(l, now))).length;
  const stats = [
    { label: "Lectures today", value: today.length, tone: "text-ink" },
    { label: "Confirmed", value: count("confirmed"), tone: "text-ok" },
    { label: "Awaiting or no response", value: count("awaiting", "no_response"), tone: "text-wait" },
    { label: "Cancelled", value: count("cancelled"), tone: "text-stop" },
  ];
  const attention = unresolved.length + proposals.length;

  return (
    <>
      <PageHeader eyebrow={fmtDayLong(now, tz)} title="Timetable office">
        <Link href="/admin/lectures/new" className="btn btn-primary">
          <Icon name="plus" />
          Add lecture
        </Link>
      </PageHeader>

      {setupIncomplete && (
        <section className="card mb-8 border-board p-5">
          <p className="eyebrow">Getting started</p>
          <h2 className="mt-1 font-display text-xl font-semibold">Prepare your institution&apos;s timetable</h2>
          <ol className="mt-4 grid gap-3 sm:grid-cols-3">
            <li className="rounded-xl border border-line bg-white p-3.5">
              <p className="text-sm font-semibold">
                1. Catalogue {catalogueReady ? "✓" : ""}
              </p>
              <p className="mt-1 text-xs leading-snug text-muted">
                Add courses ({catalogueCounts.courses}), venues ({catalogueCounts.venues}) and class groups ({catalogueCounts.groups}).
              </p>
              <Link href="/admin/catalogue" className="btn btn-ghost btn-sm mt-3">
                Open catalogue
              </Link>
            </li>
            <li className="rounded-xl border border-line bg-white p-3.5">
              <p className="text-sm font-semibold">
                2. Lecturers &amp; students {lecturerCount.n > 0 ? "✓" : ""}
              </p>
              <p className="mt-1 text-xs leading-snug text-muted">
                Create lecturer accounts ({lecturerCount.n} active). Students can also self-register.
              </p>
              <Link href="/admin/people" className="btn btn-ghost btn-sm mt-3">
                Manage people
              </Link>
            </li>
            <li className="rounded-xl border border-line bg-white p-3.5">
              <p className="text-sm font-semibold">
                3. Schedule lectures {lectureTotal.n > 0 ? "✓" : ""}
              </p>
              <p className="mt-1 text-xs leading-snug text-muted">
                Add lectures individually, as weekly series, or via CSV import.
              </p>
              <Link href="/admin/lectures/new" className="btn btn-primary btn-sm mt-3">
                Add lecture
              </Link>
            </li>
          </ol>
        </section>
      )}

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((st) => (
          <div key={st.label} className="card px-4 py-4">
            <dd className={`font-mono text-4xl leading-none font-semibold tabular-nums ${st.tone}`}>{st.value}</dd>
            <dt className="mt-2 text-[13px] font-medium text-muted">{st.label}</dt>
          </div>
        ))}
      </dl>

      <section className="mt-10">
        <SectionTitle aside={attention ? `${attention} open` : undefined}>Needs attention</SectionTitle>
        {attention === 0 ? (
          <Empty title="Nothing is waiting on you">
            Unanswered confirmations and reschedule requests from lecturers appear here.
          </Empty>
        ) : (
          <ul className="grid gap-3">
            {unresolved.map((l) => (
              <li key={`u${l.id}`} className={`card p-4 sm:p-5 ${l.escalatedAt ? "border-wait" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                  <div className="min-w-0">
                    <p className="eyebrow !text-wait">
                      {l.escalatedAt ? "No response · escalated" : "Awaiting confirmation"}
                      {untilLabel(l.startsAt, l.endsAt, now) ? ` · ${untilLabel(l.startsAt, l.endsAt, now)}` : ""}
                    </p>
                    <p className="mt-2 leading-snug">
                      <Link href={`/lectures/${l.id}`} className="font-display font-semibold hover:underline">
                        {l.courseCode} at {fmtTime(l.startsAt, tz)}
                      </Link>{" "}
                      <span className="text-muted">
                        · {l.lecturerName} · {l.venueName} · {l.groupName}
                      </span>
                    </p>
                    <p className="mt-1 text-sm text-muted">
                      Reminder sent {l.reminderSentAt ? fmtTime(l.reminderSentAt, tz) : "earlier"}
                      {l.followUpSentAt ? `, follow-up ${fmtTime(l.followUpSentAt, tz)}` : ""}. Students still see
                      &ldquo;Awaiting confirmation&rdquo;.
                    </p>
                  </div>
                  <ActionForm action="confirmOnBehalf" className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="lectureId" value={l.id} />
                    <SubmitButton className="btn btn-ghost btn-sm">Lecturer confirmed to me</SubmitButton>
                    <Link href={`/lectures/${l.id}`} className="btn btn-ghost btn-sm">
                      Cancel or change
                    </Link>
                  </ActionForm>
                </div>
              </li>
            ))}
            {proposals.map((l) => (
              <li key={`p${l.id}`} className="card p-4 sm:p-5">
                <p className="eyebrow !text-move">Reschedule request</p>
                <p className="mt-2 leading-snug">
                  <Link href={`/lectures/${l.id}`} className="font-display font-semibold hover:underline">
                    {l.courseCode}
                  </Link>{" "}
                  <span className="text-muted">
                    · {l.lecturerName} can&apos;t take {fmtDayShort(l.startsAt, tz)} at {fmtTime(l.startsAt, tz)} · {l.groupName}
                  </span>
                </p>
                {l.statusReason && <p className="mt-1 text-sm text-muted">{l.statusReason}</p>}
                <p className="mt-3 text-[15px]">
                  Suggested instead:{" "}
                  <strong className="font-mono font-semibold">
                    {l.proposedStartsAt ? `${fmtDayShort(l.proposedStartsAt, tz)} ${fmtTime(l.proposedStartsAt, tz)}` : ""}
                  </strong>{" "}
                  in {l.venueName}
                </p>
                <ActionForm action="resolveProposal" className="mt-4 flex flex-wrap items-center gap-2">
                  <input type="hidden" name="lectureId" value={l.id} />
                  <SubmitButton name="decision" value="approve" className="btn btn-primary btn-sm">
                    Approve new time
                  </SubmitButton>
                  <SubmitButton name="decision" value="decline" className="btn btn-ghost btn-sm">
                    Decline
                  </SubmitButton>
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <SectionTitle aside={<Link href="/timetable" className="font-medium text-ink underline underline-offset-4">Whole week</Link>}>
          Today&apos;s board
        </SectionTitle>
        {today.length ? (
          <LectureList items={today} tz={tz} now={now} audience="admin" />
        ) : (
          <Empty title="No lectures today">Nothing is on the timetable for today.</Empty>
        )}
      </section>
    </>
  );
}
