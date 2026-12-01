import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { Icon } from "@/components/icons";
import { Empty, PageHeader, SectionTitle } from "@/components/ui";
import { db } from "@/db";
import { lectureEvents, lectures, notifications, users } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { fmtDayShort } from "@/lib/time";

export const metadata: Metadata = { title: "Reports" };

type Search = Promise<Record<string, string | string[] | undefined>>;
const RANGES = [7, 30, 90];

// Outcome counts shared by the summary and the per-lecturer table.
const outcome = {
  total: sql<number>`count(*)::int`,
  confirmed: sql<number>`count(*) filter (where ${lectures.lecturerConfirmedAt} is not null and ${lectures.status} <> 'cancelled')::int`,
  cancelled: sql<number>`count(*) filter (where ${lectures.status} = 'cancelled')::int`,
  noResponse: sql<number>`count(*) filter (where ${lectures.lecturerConfirmedAt} is null and ${lectures.status} <> 'cancelled')::int`,
  avgMinutes: sql<
    number | null
  >`(avg(extract(epoch from (${lectures.lecturerConfirmedAt} - ${lectures.reminderSentAt})) / 60) filter (where ${lectures.lecturerConfirmedAt} > ${lectures.reminderSentAt}))::float`,
};

const pct = (n: number, total: number) => (total ? `${Math.round((n / total) * 100)}%` : "–");
const mins = (v: number | null) => (v === null ? "–" : `${Math.max(1, Math.round(v))} min`);

export default async function ReportsPage({ searchParams }: { searchParams: Search }) {
  await requireRole("admin");
  const sp = await searchParams;
  const days = RANGES.find((d) => String(d) === sp.days) ?? 30;
  const s = await getSettings();
  const now = new Date();
  const since = new Date(now.getTime() - days * 86400_000);
  // Lectures that have finished inside the window, so every one has a final outcome.
  const finished = and(gte(lectures.startsAt, since), lte(lectures.endsAt, now));

  const [[totals], byLecturer, changes, [alerts]] = await Promise.all([
    db.select(outcome).from(lectures).where(finished),
    db
      .select({ id: users.id, name: users.name, ...outcome })
      .from(lectures)
      .innerJoin(users, eq(users.id, lectures.lecturerId))
      .where(finished)
      .groupBy(users.id, users.name)
      .orderBy(asc(users.name)),
    db
      .select({ type: lectureEvents.type, n: sql<number>`count(*)::int` })
      .from(lectureEvents)
      .where(
        and(
          gte(lectureEvents.createdAt, since),
          lte(lectureEvents.createdAt, now),
          inArray(lectureEvents.type, ["rescheduled", "venue_changed", "escalated"]),
        ),
      )
      .groupBy(lectureEvents.type),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(gte(notifications.createdAt, since), lte(notifications.createdAt, now))),
  ]);
  const changed = (type: string) => changes.find((c) => c.type === type)?.n ?? 0;

  const cards = [
    { label: "Lectures finished", value: String(totals.total), note: `${fmtDayShort(since, s.timezone)} to today`, tone: "text-ink" },
    { label: "Confirmed by lecturer", value: String(totals.confirmed), note: pct(totals.confirmed, totals.total), tone: "text-ok" },
    { label: "Cancelled", value: String(totals.cancelled), note: pct(totals.cancelled, totals.total), tone: "text-stop" },
    { label: "No response recorded", value: String(totals.noResponse), note: pct(totals.noResponse, totals.total), tone: "text-wait" },
    { label: "Rescheduled", value: String(changed("rescheduled")), note: "times moved", tone: "text-move" },
    { label: "Venue changes", value: String(changed("venue_changed")), note: "rooms changed", tone: "text-place" },
    { label: "Escalated to office", value: String(changed("escalated")), note: "after two reminders", tone: "text-wait" },
    { label: "Typical response time", value: mins(totals.avgMinutes), note: "after the reminder", tone: "text-ink" },
  ];

  return (
    <>
      <PageHeader title="Reports" sub="Confirmations, cancellations and timetable changes for lectures that have already taken place.">
        <a href={`/api/admin/report?days=${days}`} className="btn btn-ghost" download>
          <Icon name="download" />
          Download CSV
        </a>
      </PageHeader>

      <nav aria-label="Period" className="mb-6 flex flex-wrap gap-2">
        {RANGES.map((d) => (
          <Link
            key={d}
            href={`/admin/reports?days=${d}`}
            aria-current={d === days ? "page" : undefined}
            className={`btn btn-sm ${d === days ? "btn-primary" : "btn-ghost"}`}
          >
            Last {d} days
          </Link>
        ))}
      </nav>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="card px-4 py-4">
            <dd className={`font-mono text-3xl leading-none font-semibold tabular-nums ${c.tone}`}>{c.value}</dd>
            <dt className="mt-2 text-[13px] font-medium">{c.label}</dt>
            <dd className="text-[13px] text-muted">{c.note}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-[13px] text-muted">{alerts.n} alerts were delivered to inboxes in this period.</p>

      <section className="mt-10">
        <SectionTitle>By lecturer</SectionTitle>
        {byLecturer.length === 0 ? (
          <Empty title="No finished lectures in this period">Choose a longer period, or check back after today&apos;s lectures.</Empty>
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-[13px] text-muted">
                  <th scope="col" className="px-4 py-3 font-medium sm:px-5">Lecturer</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Lectures</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Confirmed</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Cancelled</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">No response</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium sm:px-5">Response time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line font-mono tabular-nums">
                {byLecturer.map((r) => (
                  <tr key={r.id}>
                    <th scope="row" className="px-4 py-3 font-sans font-semibold sm:px-5">{r.name}</th>
                    <td className="px-3 py-3 text-right">{r.total}</td>
                    <td className="px-3 py-3 text-right text-ok">{r.confirmed}</td>
                    <td className="px-3 py-3 text-right text-stop">{r.cancelled}</td>
                    <td className="px-3 py-3 text-right text-wait">{r.noResponse}</td>
                    <td className="px-4 py-3 text-right sm:px-5">{mins(r.avgMinutes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="mt-8 text-sm text-muted">
        For who changed what and when, see the{" "}
        <Link href="/history" className="font-semibold text-ink underline underline-offset-4">
          change log
        </Link>
        .
      </p>
    </>
  );
}
