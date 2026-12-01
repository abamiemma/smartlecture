import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { asc } from "drizzle-orm";
import { ActionForm, SubmitButton } from "@/components/client";
import { Logo } from "@/components/icons";
import { Field } from "@/components/ui";
import { db } from "@/db";
import { classGroups } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Create your account" };

export default async function RegisterPage() {
  if (await getCurrentUser()) redirect("/dashboard");
  const s = await getSettings();
  const groups = await db.select().from(classGroups).orderBy(asc(classGroups.name));

  return (
    <main className="on-board min-h-dvh bg-board px-5 py-8 text-chalk lg:py-14">
      <div className="mx-auto max-w-lg">
        <Link href="/" className="inline-block rounded-lg">
          <Logo onBoard />
        </Link>
        <section className="on-paper mt-8 rounded-3xl bg-paper p-6 text-ink sm:p-8">
          <h1 className="font-display text-3xl font-semibold tracking-tight">Create your student account</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Pick your class group and you&apos;ll get reminders and updates for its lectures. Lecturers and office
            staff receive their accounts from the timetable office.
          </p>
          {groups.length === 0 ? (
            <p className="mt-6 rounded-xl border border-line bg-card px-4 py-4 text-sm leading-relaxed text-muted">
              No class groups have been set up yet. Ask the timetable administrator to add your programme and class
              group under Catalogue before registering.
            </p>
          ) : (
          <ActionForm action="register" className="mt-6 grid gap-4 sm:grid-cols-2">
            <Field label="Full name" className="sm:col-span-2">
              <input name="name" required maxLength={80} autoComplete="name" className="input" />
            </Field>
            <Field
              label="Institution email"
              className="sm:col-span-2"
              hint={s.studentEmailDomain ? `Must end in @${s.studentEmailDomain}` : undefined}
            >
              <input name="email" type="email" required maxLength={160} autoComplete="email" className="input" />
            </Field>
            <Field label="Student ID">
              <input name="identifier" required maxLength={40} className="input" />
            </Field>
            <Field label="Class group">
              <select name="classGroupId" required defaultValue="" className="input">
                <option value="" disabled>
                  Choose your class
                </option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Password" hint="At least 8 characters">
              <input name="password" type="password" required minLength={8} autoComplete="new-password" className="input" />
            </Field>
            <Field label="Repeat password">
              <input name="confirm" type="password" required minLength={8} autoComplete="new-password" className="input" />
            </Field>
            <SubmitButton className="btn btn-primary sm:col-span-2">Create account</SubmitButton>
          </ActionForm>
          )}
          <p className="mt-6 text-sm text-muted">
            Already registered?{" "}
            <Link href="/" className="font-semibold text-ink underline underline-offset-4">
              Sign in
            </Link>
          </p>
        </section>
      </div>
    </main>
  );
}
