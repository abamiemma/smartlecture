import type { Metadata } from "next";
import Link from "next/link";
import { asc, eq, sql } from "drizzle-orm";
import { ActionForm, SubmitButton } from "@/components/client";
import { Icon } from "@/components/icons";
import { Empty, Field, PageHeader, SectionTitle } from "@/components/ui";
import { db } from "@/db";
import { classGroups, studyGroupMembers, studyGroups, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Study groups" };

export default async function GroupsPage() {
  const user = await requireUser();
  const [rows, mine, counts, classes] = await Promise.all([
    db
      .select({
        id: studyGroups.id,
        name: studyGroups.name,
        description: studyGroups.description,
        className: classGroups.name,
        creatorName: users.name,
      })
      .from(studyGroups)
      .leftJoin(classGroups, eq(classGroups.id, studyGroups.classGroupId))
      .leftJoin(users, eq(users.id, studyGroups.createdBy))
      .orderBy(asc(studyGroups.name)),
    db
      .select({ groupId: studyGroupMembers.groupId })
      .from(studyGroupMembers)
      .where(eq(studyGroupMembers.userId, user.id)),
    db
      .select({ groupId: studyGroupMembers.groupId, n: sql<number>`count(*)::int` })
      .from(studyGroupMembers)
      .groupBy(studyGroupMembers.groupId),
    db.select().from(classGroups).orderBy(asc(classGroups.name)),
  ]);
  const mySet = new Set(mine.map((m) => m.groupId));
  const countOf = new Map(counts.map((c) => [c.groupId, c.n] as const));

  return (
    <>
      <PageHeader
        title="Study groups"
        sub="Form a discussion group with classmates, join one, and talk through coursework together."
      />

      <details className="card mb-8">
        <summary className="flex min-h-14 items-center justify-between gap-3 px-5 font-semibold">
          Start a study group
          <Icon name="plus" className="text-muted" />
        </summary>
        <ActionForm action="createStudyGroup" resetOnSuccess className="grid gap-4 border-t border-line p-5 sm:grid-cols-2">
          <Field label="Group name" className="sm:col-span-2">
            <input name="name" required minLength={3} maxLength={60} placeholder="e.g. CSC 201 revision circle" className="input" />
          </Field>
          <Field label="What is it about?" className="sm:col-span-2">
            <textarea name="description" maxLength={500} rows={2} placeholder="Optional: topics, meeting times…" className="input" />
          </Field>
          <Field label="Linked class (optional)" hint="Just a label so classmates can find it. Anyone can still join.">
            <select name="classGroupId" defaultValue="" className="input">
              <option value="">Open to everyone</option>
              {classes.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </Field>
          <SubmitButton className="btn btn-primary sm:col-span-2 sm:justify-self-start">Create group</SubmitButton>
        </ActionForm>
      </details>

      <SectionTitle aside={`${rows.length} group${rows.length === 1 ? "" : "s"}`}>All study groups</SectionTitle>
      {rows.length === 0 ? (
        <Empty title="No study groups yet">
          Start the first one above — revision is better together.
        </Empty>
      ) : (
        <ul className="grid gap-3">
          {rows.map((g) => {
            const joined = mySet.has(g.id);
            return (
              <li key={g.id} className="card p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 leading-snug">
                      <Link href={`/groups/${g.id}`} className="font-display font-semibold hover:underline">
                        {g.name}
                      </Link>
                      {g.className && (
                        <span className="rounded-full bg-idle-soft px-2 py-0.5 text-[11px] font-semibold text-idle">
                          {g.className}
                        </span>
                      )}
                      {joined && (
                        <span className="rounded-full bg-ok-soft px-2 py-0.5 text-[11px] font-semibold text-ok">
                          Joined
                        </span>
                      )}
                    </p>
                    {g.description && <p className="mt-1 text-sm text-muted">{g.description}</p>}
                    <p className="mt-1 text-[13px] text-muted">
                      {countOf.get(g.id) ?? 0} member{countOf.get(g.id) === 1 ? "" : "s"}
                      {g.creatorName ? ` · started by ${g.creatorName}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link href={`/groups/${g.id}`} className="btn btn-ghost btn-sm">
                      Open
                    </Link>
                    {!joined && (
                      <ActionForm action="joinStudyGroup" className="grid gap-2">
                        <input type="hidden" name="groupId" value={g.id} />
                        <SubmitButton className="btn btn-primary btn-sm">Join</SubmitButton>
                      </ActionForm>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}