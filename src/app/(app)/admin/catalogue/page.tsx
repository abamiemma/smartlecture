import type { Metadata } from "next";
import type { ReactNode } from "react";
import { asc, eq, sql } from "drizzle-orm";
import { ActionForm, SubmitButton } from "@/components/client";
import { Icon } from "@/components/icons";
import { PageHeader, SectionTitle } from "@/components/ui";
import { db } from "@/db";
import { classGroups, courses, users, venues } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import type { ActionName } from "@/lib/types";

export const metadata: Metadata = { title: "Catalogue" };

function Row({ action, remove, summary, children }: { action: ActionName; remove: ActionName; summary: ReactNode; children: ReactNode }) {
  return (
    <li>
      <details>
        <summary className="flex min-h-13 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-white">
          <span className="min-w-0 leading-snug">{summary}</span>
          <span className="shrink-0 text-[13px] font-medium text-muted">Edit</span>
        </summary>
        <div className="grid gap-3 border-t border-line bg-white/60 p-4">
          <ActionForm action={action} className="grid gap-3">
            {children}
            <SubmitButton className="btn btn-primary btn-sm justify-self-start">Save</SubmitButton>
          </ActionForm>
          <details className="border-t border-line pt-3">
            <summary className="cursor-pointer text-[13px] font-medium text-stop">Delete…</summary>
            <ActionForm action={remove} className="mt-3 grid gap-2">
              {children}
              <p className="text-[13px] leading-snug text-muted">
                This can’t be undone. Anything already on the timetable that uses it must be moved or removed first.
              </p>
              <SubmitButton className="btn btn-danger btn-sm justify-self-start">Yes, delete</SubmitButton>
            </ActionForm>
          </details>
        </div>
      </details>
    </li>
  );
}

function AddForm({ action, label, children }: { action: ActionName; label: string; children: ReactNode }) {
  return (
    <ActionForm action={action} resetOnSuccess className="card mt-3 grid gap-3 border-dashed p-4">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <Icon name="plus" />
        {label}
      </p>
      {children}
      <SubmitButton className="btn btn-ghost btn-sm justify-self-start">Add</SubmitButton>
    </ActionForm>
  );
}

const input = "input !min-h-10 !text-[15px]";

export default async function CataloguePage() {
  await requireRole("admin");
  const [courseRows, groupRows, venueRows] = await Promise.all([
    db.select().from(courses).orderBy(asc(courses.code)),
    db
      .select({
        id: classGroups.id,
        name: classGroups.name,
        programme: classGroups.programme,
        students: sql<number>`count(${users.id}) filter (where ${users.role} = 'student' and ${users.active})::int`,
      })
      .from(classGroups)
      .leftJoin(users, eq(users.classGroupId, classGroups.id))
      .groupBy(classGroups.id)
      .orderBy(asc(classGroups.name)),
    db.select().from(venues).orderBy(asc(venues.name)),
  ]);

  return (
    <>
      <PageHeader
        title="Catalogue"
        sub="The courses, class groups and venues that lectures are built from. Renaming one updates every lecture that uses it."
      />
      <div className="grid gap-10 lg:grid-cols-2">
        <section>
          <SectionTitle aside={`${courseRows.length}`}>Courses</SectionTitle>
          <ul className="card divide-y divide-line overflow-hidden">
            {courseRows.map((c) => (
              <Row
                key={c.id}
                action="saveCourse"
                remove="deleteCourse"
                summary={<><span className="font-display font-semibold">{c.code}</span> <span className="text-muted">{c.title}</span></>}
              >
                <input type="hidden" name="id" value={c.id} />
                <input name="code" required maxLength={20} defaultValue={c.code} aria-label="Course code" className={input} />
                <input name="title" required maxLength={120} defaultValue={c.title} aria-label="Course title" className={input} />
              </Row>
            ))}
            {courseRows.length === 0 && <li className="px-4 py-4 text-sm text-muted">No courses yet.</li>}
          </ul>
          <AddForm action="saveCourse" label="New course">
            <input name="code" required maxLength={20} placeholder="Code, e.g. CSC 301" aria-label="Course code" className={input} />
            <input name="title" required maxLength={120} placeholder="Title" aria-label="Course title" className={input} />
          </AddForm>
        </section>

        <section>
          <SectionTitle aside={`${venueRows.length}`}>Venues</SectionTitle>
          <ul className="card divide-y divide-line overflow-hidden">
            {venueRows.map((v) => (
              <Row
                key={v.id}
                action="saveVenue"
                remove="deleteVenue"
                summary={<><span className="font-semibold">{v.name}</span>{" "}<span className="text-muted">{[v.location, v.capacity ? `seats ${v.capacity}` : ""].filter(Boolean).join(" · ")}</span></>}
              >
                <input type="hidden" name="id" value={v.id} />
                <input name="name" required maxLength={80} defaultValue={v.name} aria-label="Venue name" className={input} />
                <input name="location" maxLength={120} defaultValue={v.location} placeholder="Building or location" aria-label="Location" className={input} />
                <input name="capacity" type="number" min={1} defaultValue={v.capacity ?? ""} placeholder="Seats" aria-label="Capacity" className={input} />
              </Row>
            ))}
            {venueRows.length === 0 && <li className="px-4 py-4 text-sm text-muted">No venues yet.</li>}
          </ul>
          <AddForm action="saveVenue" label="New venue">
            <input name="name" required maxLength={80} placeholder="Name, e.g. Lecture Hall C" aria-label="Venue name" className={input} />
            <input name="location" maxLength={120} placeholder="Building or location" aria-label="Location" className={input} />
            <input name="capacity" type="number" min={1} placeholder="Seats (optional)" aria-label="Capacity" className={input} />
          </AddForm>
        </section>

        <section className="lg:col-span-2">
          <SectionTitle aside={`${groupRows.length}`}>Programmes and class groups</SectionTitle>
          <ul className="card divide-y divide-line overflow-hidden">
            {groupRows.map((g) => (
              <Row
                key={g.id}
                action="saveGroup"
                remove="deleteGroup"
                summary={<><span className="font-semibold">{g.name}</span>{" "}<span className="text-muted">· {g.students} student{g.students === 1 ? "" : "s"}</span></>}
              >
                <input type="hidden" name="id" value={g.id} />
                <input name="name" required maxLength={120} defaultValue={g.name} aria-label="Class group name" className={input} />
                <input name="programme" maxLength={120} defaultValue={g.programme} placeholder="Programme" aria-label="Programme" className={input} />
              </Row>
            ))}
          </ul>
          <AddForm action="saveGroup" label="New class group">
            <input name="name" required maxLength={120} placeholder="Name, e.g. BSc Computer Science · Level 100" aria-label="Class group name" className={input} />
            <input name="programme" maxLength={120} placeholder="Programme, e.g. BSc Computer Science" aria-label="Programme" className={input} />
          </AddForm>
        </section>
      </div>
    </>
  );
}