import Link from "next/link";
import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { ActionForm, LoginForm, SubmitButton } from "@/components/client";
import { Logo } from "@/components/icons";
import DeveloperCredit from "@/components/credit";
import { Field, StatusChip } from "@/components/ui";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { STATUS_META, type LectureStatus } from "@/lib/status";

const STATUSES: LectureStatus[] = ["awaiting", "confirmed", "cancelled", "rescheduled", "venue_changed"];

const before = (m: number) => (m > 0 ? `${m} min before` : m === 0 ? "At the start" : `${-m} min after start`);

export default async function HomePage() {
  if (await getCurrentUser()) redirect("/dashboard");
  const [s, [{ userCount }]] = await Promise.all([
    getSettings(),
    db.select({ userCount: sql<number>`count(*)::int` }).from(users),
  ]);

  const needsSetup = userCount === 0;
  const zones = needsSetup
    ? ["UTC", ...Intl.supportedValuesOf("timeZone").filter((z) => z !== "UTC")]
    : [];

  const steps = [
    { at: before(s.reminderLeadMinutes), text: "An automatic reminder is sent to the assigned lecturer and all students in the class." },
    {
      at: before(s.reminderLeadMinutes - s.followUpAfterMinutes),
      text: "If there is no response yet, the lecturer receives a follow-up reminder.",
    },
    {
      at: before(s.reminderLeadMinutes - s.escalateAfterMinutes),
      text: "Unanswered confirmations are escalated to the timetable office. Silence never cancels a lecture.",
    },
  ];

  return (
    <main className="on-board min-h-dvh bg-board text-chalk">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-x-16 lg:px-10 lg:py-14">
        <div className="lg:col-start-1 lg:row-start-1">
          <Logo onBoard />
          <p className="eyebrow mt-12 !text-signal lg:mt-20">
            {s.institutionName}
            {s.departmentName ? ` · ${s.departmentName}` : ""}
          </p>
          <h1 className="mt-4 font-display text-5xl leading-[1.02] font-semibold tracking-tight sm:text-6xl">
            Know before
            <br />
            you set off.
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-chalk-dim">
            Automated lecture notification, lecturer availability confirmation and timetable management for students,
            lecturers and academic administrators.
          </p>
        </div>

        <section
          aria-labelledby="portal-card"
          className="on-paper rounded-3xl bg-paper p-6 text-ink sm:p-8 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-12 lg:self-start"
        >
          {needsSetup ? (
            <>
              <p className="eyebrow">First-time installation</p>
              <h2 id="portal-card" className="mt-1 font-display text-2xl font-semibold tracking-tight">
                Set up your institution
              </h2>
              <p className="mt-1 mb-6 text-sm leading-relaxed text-muted">
                Configure your institution details and create the primary administrator account. You can add courses,
                venues, class groups, lecturers and timetables straight after.
              </p>
              <ActionForm action="setupInstitution" className="grid gap-4 sm:grid-cols-2">
                <Field label="Institution name" className="sm:col-span-2">
                  <input
                    name="institutionName"
                    required
                    maxLength={100}
                    placeholder="e.g. University of Ghana"
                    className="input"
                  />
                </Field>
                <Field label="Department / Programme (optional)" className="sm:col-span-2">
                  <input
                    name="departmentName"
                    maxLength={100}
                    placeholder="e.g. Department of Computer Science"
                    className="input"
                  />
                </Field>
                <Field label="Time zone" className="sm:col-span-2">
                  <select name="timezone" defaultValue={s.timezone} className="input">
                    {zones.map((z) => (
                      <option key={z} value={z}>
                        {z}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field
                  label="Student email domain (optional)"
                  className="sm:col-span-2"
                  hint="Restrict student self-registration to this domain (e.g. st.ug.edu.gh), or leave blank."
                >
                  <input name="domain" maxLength={120} placeholder="Any email address" className="input" />
                </Field>

                <div className="border-t border-line pt-3 sm:col-span-2">
                  <p className="eyebrow">Administrator account</p>
                </div>
                <Field label="Full name" className="sm:col-span-2">
                  <input name="name" required maxLength={80} autoComplete="name" className="input" />
                </Field>
                <Field label="Email address">
                  <input name="email" type="email" required maxLength={160} autoComplete="email" className="input" />
                </Field>
                <Field label="Staff ID (optional)">
                  <input name="identifier" maxLength={40} placeholder="e.g. ADM-001" className="input" />
                </Field>
                <Field label="Password" hint="At least 8 characters">
                  <input name="password" type="password" required minLength={8} autoComplete="new-password" className="input" />
                </Field>
                <Field label="Confirm password">
                  <input name="confirm" type="password" required minLength={8} autoComplete="new-password" className="input" />
                </Field>
                <SubmitButton className="btn btn-primary sm:col-span-2">
                  Complete setup and sign in
                </SubmitButton>
              </ActionForm>
            </>
          ) : (
            <>
              <h2 id="portal-card" className="font-display text-2xl font-semibold tracking-tight">
                Sign in
              </h2>
              <p className="mt-1 mb-6 text-sm text-muted">
                Students, lecturers and timetable administrators sign in with their institutional account.
              </p>
              <LoginForm />
              <p className="mt-4 text-sm">
                <Link href="/forgot" className="font-semibold text-ink underline underline-offset-4">
                  Forgot your password?
                </Link>
              </p>
              <p className="mt-6 text-sm text-muted">
                New student?{" "}
                <Link href="/register" className="font-semibold text-ink underline underline-offset-4">
                  Create your account
                </Link>
              </p>
            </>
          )}
        </section>

        <div className="grid gap-10 lg:col-start-1 lg:row-start-2">
          <section aria-label="Lecture status definitions">
            <p className="eyebrow !text-chalk-dim">Lecture status definitions</p>
            <ul className="mt-3 divide-y divide-board-line overflow-hidden rounded-2xl border border-board-line bg-board-2">
              {STATUSES.map((key) => {
                const m = STATUS_META[key];
                return (
                  <li key={key} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm leading-snug text-chalk-dim">{m.meaning}</p>
                    </div>
                    <StatusChip status={key} />
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-label="How reminders work">
            <p className="eyebrow !text-chalk-dim">Automated reminder workflow</p>
            <ol className="mt-3 grid gap-5 sm:grid-cols-3">
              {steps.map((step) => (
                <li key={step.at} className="border-t-2 border-signal pt-3">
                  <p className="font-mono text-sm font-semibold text-signal">{step.at}</p>
                  <p className="mt-1.5 text-[15px] leading-snug text-chalk-dim">{step.text}</p>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </main>
      <DeveloperCredit variant="board" />
  );
}
