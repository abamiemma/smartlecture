import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { ActionForm, SubmitButton } from "@/components/client";
import { Icon } from "@/components/icons";
import { Field, PageHeader, SectionTitle } from "@/components/ui";
import { db } from "@/db";
import { classGroups, studyGroupMembers, studyGroups, studyMessages, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { fmtStamp } from "@/lib/time";

export const metadata: Metadata = { title: "Study group" };

export default async function StudyGroupPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();

  const [group] = await db
    .select({
      id: studyGroups.id,
      name: studyGroups.name,
      description: studyGroups.description,
      createdBy: studyGroups.createdBy,
      className: classGroups.name,
    })
    .from(studyGroups)
    .leftJoin(classGroups, eq(classGroups.id, studyGroups.classGroupId))
    .where(eq(studyGroups.id, id))
    .limit(1);
  if (!group) notFound();

  const [membership, members, messages] = await Promise.all([
    db
      .select({ id: studyGroupMembers.id })
      .from(studyGroupMembers)
      .where(and(eq(studyGroupMembers.groupId, id), eq(studyGroupMembers.userId, user.id)))
      .limit(1),
    db
      .select({ id: users.id, name: users.name, role: users.role })
      .from(studyGroupMembers)
      .innerJoin(users, eq(users.id, studyGroupMembers.userId))
      .where(eq(studyGroupMembers.groupId, id))
      .orderBy(asc(users.name)),
    db
      .select({
        id: studyMessages.id,
        body: studyMessages.body,
        createdAt: studyMessages.createdAt,
        authorName: users.name,
      })
      .from(studyMessages)
      .leftJoin(users, eq(users.id, studyMessages.userId))
      .where(eq(studyMessages.groupId, id))
      .orderBy(asc(studyMessages.createdAt), asc(studyMessages.id))
      .limit(200),
  ]);

  const isMember = membership.length > 0;
  if (!isMember && user.role === "student") notFound();

  const s = await getSettings();
  const canPost = isMember || user.role !== "student";
  const canDelete = group.createdBy === user.id || user.role === "admin";

  return (
    <>
      <Link href="/groups" className="mb-5 inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-muted hover:text-ink">
        <Icon name="left" />
        Study groups
      </Link>
      <PageHeader
        title={group.name}
        sub={`${group.className ? `${group.className} · ` : ""}${members.length} member${members.length === 1 ? "" : "s"}`}
      />
      {group.description && <p className="mb-6 max-w-2xl text-[15px] leading-relaxed text-muted">{group.description}</p>}

      <div className="grid gap-8 lg:grid-cols-[1fr_280px]">
        <section>
          <SectionTitle>Discussion</SectionTitle>
          {messages.length === 0 ? (
            <p className="card p-5 text-sm text-muted">No messages yet. Start the discussion below.</p>
          ) : (
            <ol className="grid gap-3">
              {messages.map((m) => {
                const mine = m.authorName === user.name;
                return (
                  <li key={m.id} className={`card max-w-xl p-4 ${mine ? "justify-self-end border-board" : ""}`}>
                    <p className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-sm font-semibold">{m.authorName ?? "Former member"}</span>
                      <span className="font-mono text-xs text-muted">{fmtStamp(m.createdAt, s.timezone, new Date())}</span>
                    </p>
                    <p className="mt-1.5 text-[15px] leading-relaxed whitespace-pre-wrap">{m.body}</p>
                  </li>
                );
              })}
            </ol>
          )}
          {canPost ? (
            <ActionForm action="postStudyMessage" resetOnSuccess className="card mt-4 grid gap-3 p-4">
              <input type="hidden" name="groupId" value={group.id} />
              <Field label="Write a message">
                <textarea name="body" required maxLength={2000} rows={3} placeholder="Ask a question or share notes…" className="input" />
              </Field>
              <SubmitButton className="btn btn-primary justify-self-start">Post message</SubmitButton>
            </ActionForm>
          ) : (
            <ActionForm action="joinStudyGroup" className="card mt-4 grid gap-2 p-4">
              <input type="hidden" name="groupId" value={group.id} />
              <p className="text-sm text-muted">Join this group to take part in the discussion.</p>
              <SubmitButton className="btn btn-primary justify-self-start">Join group</SubmitButton>
            </ActionForm>
          )}
        </section>

        <aside className="grid content-start gap-6">
          <section>
            <SectionTitle>Members</SectionTitle>
            <ul className="card divide-y divide-line overflow-hidden">
              {members.map((m) => (
                <li key={m.id} className="px-4 py-2.5 text-sm">
                  <span className="font-medium">{m.name}</span>{" "}
                  <span className="text-muted">{m.role === "student" ? "Student" : m.role === "lecturer" ? "Lecturer" : "Office"}</span>
                </li>
              ))}
              {members.length === 0 && <li className="px-4 py-3 text-sm text-muted">No members yet.</li>}
            </ul>
          </section>
          <section className="grid gap-2">
            {isMember && (
              <ActionForm action="leaveStudyGroup" className="grid gap-2">
                <input type="hidden" name="groupId" value={group.id} />
                <SubmitButton className="btn btn-ghost btn-sm">Leave group</SubmitButton>
              </ActionForm>
            )}
            {canDelete && (
              <ActionForm action="deleteStudyGroup" className="grid gap-2">
                <input type="hidden" name="groupId" value={group.id} />
                <SubmitButton className="btn btn-ghost btn-sm !text-stop">Delete group</SubmitButton>
              </ActionForm>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}