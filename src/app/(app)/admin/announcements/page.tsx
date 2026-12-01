import type { Metadata } from "next";
import { asc, desc, eq } from "drizzle-orm";
import { ActionForm, SubmitButton } from "@/components/client";
import { Empty, Field, PageHeader, SectionTitle } from "@/components/ui";
import { db } from "@/db";
import { announcements, classGroups, users } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { cap, fmtStamp } from "@/lib/time";

export const metadata: Metadata = { title: "Announcements" };

export default async function AnnouncementsPage() {
  await requireRole("admin");
  const s = await getSettings();
  const now = new Date();
  const [groups, sent] = await Promise.all([
    db.select().from(classGroups).orderBy(asc(classGroups.name)),
    db
      .select({
        id: announcements.id,
        title: announcements.title,
        body: announcements.body,
        audience: announcements.audience,
        recipientCount: announcements.recipientCount,
        createdAt: announcements.createdAt,
        author: users.name,
      })
      .from(announcements)
      .leftJoin(users, eq(users.id, announcements.authorId))
      .orderBy(desc(announcements.id))
      .limit(50),
  ]);

  return (
    <>
      <PageHeader
        title="Announcements"
        sub="Send a message to the whole institution or to one class. It arrives in each person's alerts straight away."
      />

      <ActionForm action="sendAnnouncement" resetOnSuccess className="card grid gap-4 p-5 sm:grid-cols-2">
        <Field label="Send to">
          <select name="audience" defaultValue="all" className="input">
            <option value="all">Everyone (students and lecturers)</option>
            <option value="students">All students</option>
            <option value="lecturers">All lecturers</option>
            <optgroup label="One class group">
              {groups.map((g) => (
                <option key={g.id} value={`group:${g.id}`}>
                  {g.name}
                </option>
              ))}
            </optgroup>
          </select>
        </Field>
        <Field label="Title">
          <input name="title" required minLength={3} maxLength={120} className="input" />
        </Field>
        <Field label="Message" className="sm:col-span-2">
          <textarea name="body" required minLength={3} maxLength={1000} rows={4} className="input" />
        </Field>
        <SubmitButton className="btn btn-primary sm:col-span-2 sm:justify-self-start">Send announcement</SubmitButton>
      </ActionForm>

      <section className="mt-10">
        <SectionTitle>Sent</SectionTitle>
        {sent.length === 0 ? (
          <Empty title="No announcements yet">Messages you send will be listed here with who received them.</Empty>
        ) : (
          <ul className="card divide-y divide-line overflow-hidden">
            {sent.map((a) => (
              <li key={a.id} className="px-4 py-4 sm:px-5">
                <p className="text-[15px] font-semibold">{a.title}</p>
                <p className="mt-1 text-sm leading-relaxed whitespace-pre-line text-muted">{a.body}</p>
                <p className="mt-2 font-mono text-xs text-muted">
                  {cap(fmtStamp(a.createdAt, s.timezone, now))} · {a.audience} · {a.recipientCount} recipient
                  {a.recipientCount === 1 ? "" : "s"}
                  {a.author ? ` · ${a.author}` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
