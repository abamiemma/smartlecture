import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/client";
import { Icon } from "@/components/icons";
import { LectureFields, loadLectureOptions } from "@/components/lecture-fields";
import { Empty, Field, PageHeader, SectionTitle } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { addDays, dateKey } from "@/lib/time";

export const metadata: Metadata = { title: "Add lecture" };

export default async function NewLecturePage() {
  await requireRole("admin");
  const s = await getSettings();
  const options = await loadLectureOptions();
  const tomorrow = addDays(dateKey(new Date(), s.timezone), 1);
  const ready = options.courses.length && options.lecturers.length && options.groups.length && options.venues.length;
  const example = ready
    ? `${options.courses[0].code}, ${options.lecturers[0].email}, ${options.groups[0].name}, ${options.venues[0].name}, ${tomorrow}, 09:00, 11:00`
    : "";

  return (
    <>
      <Link href="/timetable" className="mb-5 inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-muted hover:text-ink">
        <Icon name="left" />
        Timetable
      </Link>
      <PageHeader
        title="Add to the timetable"
        sub="Every entry is checked for clashes: a venue, a lecturer or a class group can't be in two places at once."
      />

      {!ready ? (
        <Empty title="Set up the catalogue first">
          A lecture needs a course, a lecturer, a class group and a venue. Add them under Catalogue and People, then
          come back.
        </Empty>
      ) : (
        <div className="grid gap-10">
          <section>
            <SectionTitle>One lecture, or a weekly series</SectionTitle>
            <ActionForm action="createLectures" className="card grid gap-4 p-5 sm:grid-cols-2">
              <LectureFields options={options} tz={s.timezone} defaults={{ date: tomorrow, start: "09:00", end: "11:00" }} />
              <Field
                label="Repeat weekly for"
                className="sm:col-span-2"
                hint="Creates one lecture per week on the same weekday and time. If any week clashes, nothing is saved."
              >
                <select name="weeks" defaultValue="1" className="input">
                  <option value="1">This date only</option>
                  {[2, 4, 6, 8, 10, 12, 14, 16].map((n) => (
                    <option key={n} value={n}>
                      {n} weeks
                    </option>
                  ))}
                </select>
              </Field>
              <SubmitButton className="btn btn-primary sm:col-span-2 sm:justify-self-start">Add to timetable</SubmitButton>
            </ActionForm>
          </section>

          <section>
            <SectionTitle>Import a timetable</SectionTitle>
            <ActionForm action="importLectures" resetOnSuccess className="card grid gap-4 p-5">
              <Field
                label="Paste rows (CSV)"
                hint={
                  <>
                    One lecture per line, seven columns:{" "}
                    <code className="font-mono text-xs text-ink">
                      course_code, lecturer_email, class_group, venue, date, start, end
                    </code>
                    . Dates as YYYY-MM-DD, times as HH:MM in {s.timezone}. Names must match the catalogue exactly. The
                    import is all-or-nothing.
                  </>
                }
              >
                <textarea
                  name="csv"
                  required
                  rows={6}
                  spellCheck={false}
                  placeholder={example}
                  className="input font-mono !text-sm"
                />
              </Field>
              <SubmitButton className="btn btn-primary sm:justify-self-start">Check and import</SubmitButton>
            </ActionForm>
          </section>
        </div>
      )}
    </>
  );
}
