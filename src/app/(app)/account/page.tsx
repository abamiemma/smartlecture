import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { ActionForm, SubmitButton } from "@/components/client";
import PushSettingsCard from "@/components/push-settings";
import { Field, PageHeader, SectionTitle } from "@/components/ui";
import { db } from "@/db";
import { classGroups } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/types";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const user = await requireUser();
  const [group] = user.classGroupId
    ? await db.select({ name: classGroups.name }).from(classGroups).where(eq(classGroups.id, user.classGroupId))
    : [];

  const details = [
    { label: "Name", value: user.name },
    { label: "Email", value: user.email },
    { label: "Role", value: ROLE_LABEL[user.role] },
    { label: user.role === "student" ? "Student ID" : "Staff ID", value: user.identifier ?? "Not set" },
    ...(group ? [{ label: "Class group", value: group.name }] : []),
  ];

  return (
    <>
      <PageHeader title="Your account" sub="Your details, notifications and password." />

      <dl className="card grid gap-x-8 gap-y-4 p-5 sm:grid-cols-2">
        {details.map((d) => (
          <div key={d.label} className="min-w-0">
            <dt className="text-[13px] text-muted">{d.label}</dt>
            <dd className="truncate text-[15px] font-medium">{d.value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-[13px] text-muted">
        Something wrong here? Ask the timetable office to correct your details.
      </p>

      <section className="mt-10">
        <SectionTitle>Notifications</SectionTitle>
        <PushSettingsCard />
      </section>

      <section className="mt-10">
        <SectionTitle>Change password</SectionTitle>
        <ActionForm action="changePassword" resetOnSuccess className="card grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Current password" className="sm:col-span-2">
            <input name="current" type="password" required autoComplete="current-password" className="input" />
          </Field>
          <Field label="New password" hint="At least 8 characters">
            <input name="password" type="password" required minLength={8} autoComplete="new-password" className="input" />
          </Field>
          <Field label="Repeat new password">
            <input name="confirm" type="password" required minLength={8} autoComplete="new-password" className="input" />
          </Field>
          <p className="text-[13px] leading-snug text-muted sm:col-span-2">
            Changing your password signs you out on your other phones and computers.
          </p>
          <SubmitButton className="btn btn-primary sm:col-span-2 sm:justify-self-start">Change password</SubmitButton>
        </ActionForm>
      </section>
    </>
  );
}