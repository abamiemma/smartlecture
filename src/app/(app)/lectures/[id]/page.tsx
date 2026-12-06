import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq, sql } from "drizzle-orm";
import { ActionForm, SubmitButton } from "@/components/client";
import { Icon } from "@/components/icons";
import { LectureFields, loadLectureOptions } from "@/components/lecture-fields";
import { RespondPanel } from "@/components/respond";
import { Field, SectionTitle, StatusChip, statusLine } from "@/components/ui";
import { db } from "@/db";
import { lectureEvents, notifications, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canView, getLecture } from "@/lib/lectures";
import { getSettings } from "@/lib/settings";
import { displayStatus, EVENT_META } from "@/lib/status";
import { cap, dateKey, fmtDayLong, fmtDayShort, fmtStamp, fmtTime, untilLabel } from "@/lib/time";

export const metadata: Metadata = { title: "Lecture" };

export default async function LecturePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  const l = Number.isInteger(id) && id > 0 ? await getLecture(id) : undefined;
  // Same response whether the lecture is missing or simply not yours.
  if (!l || !canView(user, l)) notFound();

  const s = await getSettings();
  const tz = s.timezone;
  const now = new Date();
  const st = displayStatus(l, now);
  const isAdmin = user.role === "admin";
  const ended = l.endsAt <= now;
  const cancelled = l.status === "cancelled";
  const until = cancelled ? null : untilLabel(l.startsAt, l.endsAt, now);

  const [events, options, [sent]] = await Promise.all([
    db
      .select({
        id: lectureEvents.id,
        type: lectureEvents.type,
        summary: lectureEvents.summary,
        createdAt: lectureEvents.createdAt,
        actor: users.name,
      })
      .from(lectureEvents)
      .leftJoin(users, eq(users.id, lectureEvents.actorId))
      .where(eq(lectureEvents.lectureId, l.id))
      .orderBy(desc(lectureEvents.createdAt), desc(lectureEvents.id)),
    isAdmin ? loadLectureOptions() : null,
    isAdmin
      ? db
          .select({ n: sql<number>`count(*)::int` })
          .from(notifications)
          .where(eq(notifications.lectureId, l.id))
      : [{ n: 0 }],
  ]);

  const facts = [
    { icon: "calendar" as const, label: "Date", value: fmtDayLong(l.startsAt, tz) },
    { icon: "pin" as const, label: "Venue", value: l.venueName, extra: l.venueLocation },
    { icon: "user" as const, label: "Lecturer", value: l.lecturerName },
    { icon: "users" as const, label: "Class group", value: l.groupName },
  ];

  return (
    <>
      <Link href="/timetable" className="mb-5 inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-muted hover:text-ink">
        <Icon name="left" />
        Timetable
      </Link>

      <section className="on-board overflow-hidden rounded-3xl bg-board text-chalk">
        <div className="p-5 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="eyebrow !text-chalk-dim">{l.courseCode}</p>
            <StatusChip status={st} size="lg" />
          </div>
          <h1 className="mt-4 font-display text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl">
            {l.courseTitle}
          </h1>
          <p className="mt-5 flex items-end gap-3 font-mono tabular-nums">
            <span
              className={`text-5xl leading-none font-semibold sm:text-6xl ${
                cancelled ? "text-chalk-dim line-through decoration-2" : ""
              }`}
            >
              {fmtTime(l.startsAt, tz)}
            </span>
            <span className="pb-1 text-base text-chalk-dim">to {fmtTime(l.endsAt, tz)}</span>
          </p>
          <dl className="mt-7 grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {facts.map((f) => (
              <div key={f.label} className="flex items-start gap-3">
                <Icon name={f.icon} className="mt-1 size-4 text-chalk-dim" />
                <div>
                  <dt className="text-[13px] text-chalk-dim">{f.label}</dt>
                  <dd className="text-[15px] font-medium">
                    {f.value}
                    {f.extra ? <span className="font-normal text-chalk-dim"> · {f.extra}</span> : null}
                  </dd>
                </div>
              </div>
            ))}
          </dl>
        </div>
        <p className="border-t border-board-line bg-board-2 px-5 py-4 text-[15px] leading-relaxed text-chalk-dim sm:px-8">
          {until && <strong className="font-semibold text-signal">{until}. </strong>}
          {statusLine(l, tz, now, s.reminderLeadMinutes)}
        </p>
      </section>

      {user.role === "lecturer" && !cancelled && !ended && (
        <section className="card mt-6 p-5">
          <SectionTitle>{l.lecturerConfirmedAt ? "Plans changed?" : "Will you take this lecture?"}</SectionTitle>
          {l.lecturerConfirmedAt && (
            <p className="mb-4 text-sm text-muted">
              You confirmed {fmtStamp(l.lecturerConfirmedAt, tz, now)}. If you can no longer make it, tell your students
              here.
            </p>
          )}
          <RespondPanel l={l} today={dateKey(now, tz)} />
        </section>
      )}
      {user.role === "lecturer" && cancelled && !ended && (
        <p className="card mt-6 p-5 text-sm text-muted">
          This lecture is cancelled. If it should go ahead after all, ask the timetable office to reinstate it.
        </p>
      )}

      {l.onlineUrl && !cancelled && (
        <section className="card mt-6 flex flex-wrap items-center justify-between gap-3 p-5">
          <div>
            <p className="font-semibold">Joining online</p>
            <p className="mt-1 max-w-md text-sm text-muted">
              This lecture has an online meeting room. The link opens in a new tab — join at the scheduled time.
            </p>
          </div>
          <a href={l.onlineUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
            Join online lecture
          </a>
        </section>
      )}
      {isAdmin && options && (
        <section className="mt-6 grid gap-3">
          {l.proposalStatus === "pending" && l.proposedStartsAt && (
            <div className="card border-move p-5">
              <p className="eyebrow !text-move">Reschedule request</p>
              <p className="mt-2 text-[15px]">
                {l.lecturerName} suggests{" "}
                <strong className="font-mono font-semibold">
                  {fmtDayShort(l.proposedStartsAt, tz)} {fmtTime(l.proposedStartsAt, tz)}
                </strong>{" "}
                in {l.venueName}. Approving moves the lecture and tells the class.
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
            </div>
          )}

          {!cancelled && !ended && !l.lecturerConfirmedAt && (
            <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
              <p className="max-w-md text-sm text-muted">
                Heard from {l.lecturerName} by phone or in person? Record the confirmation so students stop waiting.
              </p>
              <ActionForm action="confirmOnBehalf" className="grid gap-2">
                <input type="hidden" name="lectureId" value={l.id} />
                <SubmitButton className="btn btn-ghost btn-sm">Mark as confirmed</SubmitButton>
              </ActionForm>
            </div>
          )}

          <details className="card">
            <summary className="flex min-h-14 items-center justify-between gap-3 px-5 font-semibold">
              {cancelled ? "Reschedule to a new time" : "Change time, venue or lecturer"}
              <Icon name="sliders" className="text-muted" />
            </summary>
            <ActionForm action="updateLecture" className="grid gap-4 border-t border-line p-5 sm:grid-cols-2">
              <input type="hidden" name="lectureId" value={l.id} />
              <LectureFields
                options={options}
                tz={tz}
                defaults={{
                  courseId: l.courseId,
                  lecturerId: l.lecturerId,
                  classGroupId: l.classGroupId,
                  venueId: l.venueId,
                  date: dateKey(l.startsAt, tz),
                  start: fmtTime(l.startsAt, tz),
                  end: fmtTime(l.endsAt, tz),
                  onlineUrl: l.onlineUrl ?? "",
                }}
              />
              <p className="text-[13px] leading-snug text-muted sm:col-span-2">
                A new start time marks the lecture Rescheduled and asks the lecturer to confirm again. A new room marks
                it Venue changed. The class and the lecturer are notified either way.
              </p>
              <SubmitButton className="btn btn-primary sm:col-span-2 sm:justify-self-start">Save and notify</SubmitButton>
            </ActionForm>
          </details>

          {!cancelled && !ended && (
            <details className="card">
              <summary className="flex min-h-14 items-center justify-between gap-3 px-5 font-semibold text-stop">
                Cancel this lecture
                <Icon name="x" />
              </summary>
              <ActionForm action="cancelByOffice" className="grid gap-4 border-t border-line p-5">
                <input type="hidden" name="lectureId" value={l.id} />
                <Field label="Reason (students and the lecturer will see this)">
                  <textarea name="reason" required minLength={3} maxLength={300} rows={2} className="input" />
                </Field>
                <SubmitButton className="btn btn-danger sm:justify-self-start">Cancel lecture and notify</SubmitButton>
              </ActionForm>
            </details>
          )}

          {cancelled && l.startsAt > now && (
            <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
              <p className="max-w-md text-sm text-muted">
                Going ahead after all? Reinstating puts it back on the timetable at the original time and tells the
                class.
              </p>
              <ActionForm action="reinstate" className="grid gap-2">
                <input type="hidden" name="lectureId" value={l.id} />
                <SubmitButton className="btn btn-ghost btn-sm">Reinstate lecture</SubmitButton>
              </ActionForm>
            </div>
          )}
        </section>
      )}

      <section className="mt-10">
        <SectionTitle aside={isAdmin ? `${sent.n} alert${sent.n === 1 ? "" : "s"} delivered` : undefined}>
          What has happened
        </SectionTitle>
        <ol className="card divide-y divide-line overflow-hidden">
          {events.map((e) => {
            const meta = EVENT_META[e.type] ?? EVENT_META.update;
            return (
              <li key={e.id} className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
                <span className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-full ${meta.tone}`}>
                  <Icon name={meta.icon} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{meta.label}</p>
                  <p className="mt-0.5 text-sm leading-snug text-muted">{e.summary}</p>
                  <p className="mt-1 font-mono text-xs text-muted sm:hidden">{cap(fmtStamp(e.createdAt, tz, now))}</p>
                </div>
                <time className="hidden shrink-0 pt-0.5 text-right font-mono text-xs text-muted sm:block">
                  {cap(fmtStamp(e.createdAt, tz, now))}
                </time>
              </li>
            );
          })}
          {events.length === 0 && <li className="px-5 py-4 text-sm text-muted">Nothing recorded yet.</li>}
        </ol>
      </section>
    </>
  );
}
