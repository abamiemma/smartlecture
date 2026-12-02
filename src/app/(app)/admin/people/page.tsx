import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq, ilike, or } from "drizzle-orm";
import { ActionForm, SubmitButton } from "@/components/client";
import { Icon } from "@/components/icons";
import { Empty, Field, PageHeader } from "@/components/ui";
import { db } from "@/db";
import { classGroups, users } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { ROLE_LABEL, type Role } from "@/lib/types";
import ResetRequests from "@/components/reset-requests";

export const metadata: Metadata = { title: "People" };

type Search = Promise<Record<string, string | string[] | undefined>>;
type Group = typeof classGroups.$inferSelect;
type Person = { id: number; name: string; email: string; role: Role; identifier: string | null; classGroupId: number | null };

function UserFields({ groups, person }: { groups: Group[]; person?: Person }) {
  return (
    <>
      {person && <input type="hidden" name="userId" value={person.id} />}
      <Field label="Full name">
        <input name="name" required maxLength={80} defaultValue={person?.name} className="input" />
      </Field>
      <Field label="Email">
        <input name="email" type="email" required maxLength={160} defaultValue={person?.email} className="input" />
      </Field>
      <Field label="Role">
        <select name="role" required defaultValue={person?.role ?? "student"} className="input">
          <option value="student">Student</option>
          <option value="lecturer">Lecturer</option>
          <option value="admin">Timetable office (administrator)</option>
        </select>
      </Field>
      <Field label="Class group" hint="Students only. Decides which lectures they are told about.">
        <select name="classGroupId" defaultValue={person?.classGroupId ?? ""} className="input">
          <option value="">None</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Student or staff ID">
        <input name="identifier" maxLength={40} defaultValue={person?.identifier ?? ""} className="input" />
      </Field>
      <Field
        label={person ? "New password" : "Initial password"}
        hint={person ? "Leave empty to keep the current one. Setting one signs them out." : "At least 8 characters. Share it privately."}
      >
        <input name="password" type="password" minLength={8} required={!person} autoComplete="new-password" className="input" />
      </Field>
    </>
  );
}

export default async function PeoplePage({ searchParams }: { searchParams: Search }) {
  const admin = await requireRole("admin");
  const sp = await searchParams;
  const one = (key: string) => (typeof sp[key] === "string" ? (sp[key] as string) : "");
  const role = (["student", "lecturer", "admin"] as const).find((r) => r === one("role"));
  const q = one("q").trim().slice(0, 60);
  const editId = Number(one("edit")) || 0;

  const [groups, rows] = await Promise.all([
    db.select().from(classGroups).orderBy(asc(classGroups.name)),
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        identifier: users.identifier,
        classGroupId: users.classGroupId,
        active: users.active,
        group: classGroups.name,
      })
      .from(users)
      .leftJoin(classGroups, eq(classGroups.id, users.classGroupId))
      .where(
        and(
          role ? eq(users.role, role) : undefined,
          q ? or(ilike(users.name, `%${q}%`), ilike(users.email, `%${q}%`), ilike(users.identifier, `%${q}%`)) : undefined,
        ),
      )
      .orderBy(asc(users.role), asc(users.name)),
  ]);
  const editing = editId ? rows.find((r) => r.id === editId) : undefined;
  const tab = (value: string, label: string) => {
    const active = (role ?? "") === value;
    return (
      <Link
        key={value}
        href={value ? `/admin/people?role=${value}` : "/admin/people"}
        aria-current={active ? "page" : undefined}
        className={`btn btn-sm ${active ? "btn-primary" : "btn-ghost"}`}
      >
        {label}
      </Link>
    );
  };

  return (
    <>
      <PageHeader title="People" sub="Create, update and deactivate student, lecturer and office accounts." />

      <ResetRequests />

      {one("saved") && !editing && (
        <p role="status" className="mb-6 flex items-center gap-2 rounded-xl bg-ok-soft px-4 py-3 text-sm font-medium text-ok">
          <Icon name="check" />
          Account updated.
        </p>
      )}

      {editing ? (
        <section className="card mb-8 p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="font-display text-xl font-semibold">Edit {editing.name}</h2>
            <Link href="/admin/people" className="btn btn-ghost btn-sm">
              Close
            </Link>
          </div>
          <ActionForm key={editing.id} action="saveUser" className="grid gap-4 sm:grid-cols-2">
            <UserFields groups={groups} person={editing} />
            <SubmitButton className="btn btn-primary sm:col-span-2 sm:justify-self-start">Save changes</SubmitButton>
          </ActionForm>
        </section>
      ) : (
        <details className="card mb-8">
          <summary className="flex min-h-14 items-center justify-between gap-3 px-5 font-semibold">
            Add an account
            <Icon name="plus" className="text-muted" />
          </summary>
          <ActionForm action="saveUser" resetOnSuccess className="grid gap-4 border-t border-line p-5 sm:grid-cols-2">
            <UserFields groups={groups} />
            <SubmitButton className="btn btn-primary sm:col-span-2 sm:justify-self-start">Create account</SubmitButton>
          </ActionForm>
        </details>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filter by role" className="flex flex-wrap gap-2">
          {tab("", "Everyone")}
          {tab("student", "Students")}
          {tab("lecturer", "Lecturers")}
          {tab("admin", "Office")}
        </nav>
        <form method="get" className="flex gap-2">
          {role && <input type="hidden" name="role" value={role} />}
          <label>
            <span className="sr-only">Search people</span>
            <input name="q" defaultValue={q} placeholder="Name, email or ID" className="input !min-h-9 !w-48 !text-sm" />
          </label>
          <button type="submit" className="btn btn-ghost btn-sm">
            Search
          </button>
        </form>
      </div>

      {rows.length === 0 ? (
        <Empty title="Nobody matches">Try a different name, or clear the filter.</Empty>
      ) : (
        <ul className="card divide-y divide-line overflow-hidden">
          {rows.map((p) => (
            <li key={p.id} className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3.5 sm:px-5 ${p.active ? "" : "bg-idle-soft/50"}`}>
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 leading-snug">
                  <span className={`font-semibold ${p.active ? "" : "text-muted line-through"}`}>{p.name}</span>
                  <span className="rounded-full bg-idle-soft px-2 py-0.5 text-[11px] font-semibold text-idle">
                    {ROLE_LABEL[p.role]}
                  </span>
                  {!p.active && (
                    <span className="rounded-full bg-stop-soft px-2 py-0.5 text-[11px] font-semibold text-stop">Deactivated</span>
                  )}
                </p>
                <p className="mt-0.5 truncate text-sm text-muted">
                  {p.email}
                  {p.identifier ? ` · ${p.identifier}` : ""}
                  {p.group ? ` · ${p.group}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link href={`/admin/people?edit=${p.id}`} className="btn btn-ghost btn-sm">
                  Edit
                </Link>
                {p.id !== admin.id && (
                  <ActionForm action="setUserActive" className="grid gap-2">
                    <input type="hidden" name="userId" value={p.id} />
                    <input type="hidden" name="active" value={p.active ? "false" : "true"} />
                    <SubmitButton className="btn btn-ghost btn-sm">{p.active ? "Deactivate" : "Reactivate"}</SubmitButton>
                  </ActionForm>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
