import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { classGroups, courses, users, venues } from "@/db/schema";
import { STATUS_META, type LectureStatus } from "@/lib/status";
import { Icon } from "./icons";
import { Field } from "./ui";

export async function loadLectureOptions() {
  const [courseRows, lecturerRows, groupRows, venueRows] = await Promise.all([
    db.select().from(courses).orderBy(asc(courses.code)),
    db
      .select({ id: users.id, name: users.name, email: users.email })
      .from(users)
      .where(and(eq(users.role, "lecturer"), eq(users.active, true)))
      .orderBy(asc(users.name)),
    db.select().from(classGroups).orderBy(asc(classGroups.name)),
    db.select().from(venues).orderBy(asc(venues.name)),
  ]);
  return { courses: courseRows, lecturers: lecturerRows, groups: groupRows, venues: venueRows };
}

export type LectureOptions = Awaited<ReturnType<typeof loadLectureOptions>>;

type Defaults = {
  courseId?: number;
  lecturerId?: number;
  classGroupId?: number;
  venueId?: number;
  date?: string;
  start?: string;
  end?: string;
  onlineUrl?: string | null;
};

/** Course, lecturer, class group, venue, date and time: shared by the add and edit forms. */
export function LectureFields({ options, defaults = {}, tz }: { options: LectureOptions; defaults?: Defaults; tz: string }) {
  return (
    <>
      <Field label="Course" className="sm:col-span-2">
        <select name="courseId" required defaultValue={defaults.courseId ?? ""} className="input">
          <option value="" disabled>
            Choose a course
          </option>
          {options.courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} · {c.title}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Lecturer">
        <select name="lecturerId" required defaultValue={defaults.lecturerId ?? ""} className="input">
          <option value="" disabled>
            Choose a lecturer
          </option>
          {options.lecturers.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Class group">
        <select name="classGroupId" required defaultValue={defaults.classGroupId ?? ""} className="input">
          <option value="" disabled>
            Choose a class group
          </option>
          {options.groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Venue" className="sm:col-span-2">
        <select name="venueId" required defaultValue={defaults.venueId ?? ""} className="input">
          <option value="" disabled>
            Choose a venue
          </option>
          {options.venues.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
              {v.location ? ` · ${v.location}` : ""}
              {v.capacity ? ` · seats ${v.capacity}` : ""}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Date" className="sm:col-span-2" hint={`Times are in the institution's time zone (${tz}).`}>
        <input type="date" name="date" required defaultValue={defaults.date} className="input" />
      </Field>
      <Field label="Starts">
        <input type="time" name="start" required defaultValue={defaults.start} className="input" />
      </Field>
      <Field label="Ends">
        <input type="time" name="end" required defaultValue={defaults.end} className="input" />
      </Field>
      <Field
        label="Online meeting link (optional)"
        className="sm:col-span-2"
        hint="For online or hybrid lectures: paste a Google Meet, Zoom, Teams or Jitsi link. Students get a Join button. Leave blank for in-person only."
      >
        <input
          type="url"
          name="onlineUrl"
          defaultValue={defaults.onlineUrl ?? ""}
          maxLength={500}
          placeholder="https://…"
          className="input"
        />
      </Field>
    </>
  );
}

const LEGEND: LectureStatus[] = ["awaiting", "confirmed", "cancelled", "rescheduled", "venue_changed"];

/** The five lecture statuses and what each one means. */
export function StatusLegend() {
  return (
    <details className="card">
      <summary className="flex min-h-12 items-center justify-between px-4 text-sm font-semibold">
        What the statuses mean
        <Icon name="plus" className="size-4 text-muted" />
      </summary>
      <dl className="grid gap-3 border-t border-line px-4 py-4 sm:grid-cols-2">
        {LEGEND.map((key) => {
          const m = STATUS_META[key];
          return (
            <div key={key} className="flex items-start gap-3">
              <dt className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-full ${m.chip}`}>
                <Icon name={m.icon} className="size-3.5" />
                <span className="sr-only">{m.label}</span>
              </dt>
              <dd className="text-sm leading-snug">
                <span className="font-semibold">{m.label}.</span> <span className="text-muted">{m.meaning}</span>
              </dd>
            </div>
          );
        })}
      </dl>
    </details>
  );
}