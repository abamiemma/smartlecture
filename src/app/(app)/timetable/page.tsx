import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq, gte, lt } from "drizzle-orm";
import { Icon } from "@/components/icons";
import { loadLectureOptions } from "@/components/lecture-fields";
import { DaySections, Empty, PageHeader } from "@/components/ui";
import { lectures } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { lectureSelect, scopeFor } from "@/lib/lectures";
import { getSettings } from "@/lib/settings";
import { addDays, dateKey, isDateKey, keyLabel, startOfDay, weekStart } from "@/lib/time";

export const metadata: Metadata = { title: "Timetable" };

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function TimetablePage({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  const sp = await searchParams;
  const one = (key: string) => (typeof sp[key] === "string" ? (sp[key] as string) : undefined);
  const s = await getSettings();
  const tz = s.timezone;
  const now = new Date();

  const thisWeek = weekStart(dateKey(now, tz));
  const weekParam = one("week");
  const monday = weekStart(isDateKey(weekParam) ? weekParam : thisWeek);
  const isAdmin = user.role === "admin";
  const groupId = isAdmin ? Number(one("group")) || 0 : 0;
  const lecturerId = isAdmin ? Number(one("lecturer")) || 0 : 0;

  const [rows, options] = await Promise.all([
    lectureSelect()
      .where(
        and(
          scopeFor(user),
          gte(lectures.startsAt, startOfDay(monday, tz)),
          lt(lectures.startsAt, startOfDay(addDays(monday, 7), tz)),
          groupId ? eq(lectures.classGroupId, groupId) : undefined,
          lecturerId ? eq(lectures.lecturerId, lecturerId) : undefined,
        ),
      )
      .orderBy(asc(lectures.startsAt), asc(lectures.id)),
    isAdmin ? loadLectureOptions() : null,
  ]);

  const link = (week: string) => {
    const q = new URLSearchParams({ week });
    if (groupId) q.set("group", String(groupId));
    if (lecturerId) q.set("lecturer", String(lecturerId));
    return `/timetable?${q}`;
  };
  const added = Number(one("added")) || 0;

  return (
    <>
      <PageHeader
        eyebrow={monday === thisWeek ? "This week" : monday > thisWeek ? "Upcoming week" : "Past week"}
        title={`${keyLabel(monday)} – ${keyLabel(addDays(monday, 6))}`}
      >
        {isAdmin && (
          <Link href="/admin/lectures/new" className="btn btn-primary">
            <Icon name="plus" />
            Add lecture
          </Link>
        )}
      </PageHeader>

      {added > 0 && (
        <p role="status" className="mb-6 flex items-center gap-2 rounded-xl bg-ok-soft px-4 py-3 text-sm font-medium text-ok">
          <Icon name="check" />
          {added === 1 ? "Lecture added to the timetable." : `${added} weekly lectures added to the timetable.`}
        </p>
      )}

      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <nav aria-label="Week" className="flex items-center gap-2">
          <Link href={link(addDays(monday, -7))} className="btn btn-ghost btn-sm" aria-label="Previous week">
            <Icon name="left" />
            <span className="hidden sm:inline">Previous</span>
          </Link>
          {monday !== thisWeek && (
            <Link href={link(thisWeek)} className="btn btn-ghost btn-sm">
              This week
            </Link>
          )}
          <Link href={link(addDays(monday, 7))} className="btn btn-ghost btn-sm" aria-label="Next week">
            <span className="hidden sm:inline">Next</span>
            <Icon name="right" />
          </Link>
        </nav>

        {options && (
          <form method="get" className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="week" value={monday} />
            <label>
              <span className="sr-only">Class group</span>
              <select name="group" defaultValue={groupId || ""} className="input !min-h-9 !w-auto !text-sm">
                <option value="">All class groups</option>
                {options.groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">Lecturer</span>
              <select name="lecturer" defaultValue={lecturerId || ""} className="input !min-h-9 !w-auto !text-sm">
                <option value="">All lecturers</option>
                {options.lecturers.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="btn btn-ghost btn-sm">
              Filter
            </button>
          </form>
        )}
      </div>

      {rows.length ? (
        <DaySections rows={rows} tz={tz} now={now} audience={user.role} />
      ) : (
        <Empty title="No lectures this week">
          {isAdmin
            ? "Nothing matches this week and these filters. Add a lecture or try another week."
            : "Nothing is on your timetable for this week. Use the arrows to look at another week."}
        </Empty>
      )}
    </>
  );
}
