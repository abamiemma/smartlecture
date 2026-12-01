import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/client";
import { Field, PageHeader, SectionTitle } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { findCppBinary } from "@/lib/cpp-engine";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requireRole("admin");
  const s = await getSettings();
  const cppBinary = findCppBinary();
  const zones = ["UTC", ...Intl.supportedValuesOf("timeZone").filter((z) => z !== "UTC")];
  if (!zones.includes(s.timezone)) zones.unshift(s.timezone);

  return (
    <>
      <PageHeader title="Settings" sub="Your institution's identity, time zone, reminder rules and registration controls." />

      <ActionForm action="saveSettings" className="card grid gap-5 p-5 sm:grid-cols-2">
        <Field label="Institution name" className="sm:col-span-2">
          <input name="institutionName" required maxLength={100} defaultValue={s.institutionName} className="input" />
        </Field>
        <Field label="Department / Programme (optional)" className="sm:col-span-2">
          <input
            name="departmentName"
            maxLength={100}
            defaultValue={s.departmentName}
            placeholder="e.g. Department of Computer Science"
            className="input"
          />
        </Field>
        <Field
          label="Time zone"
          className="sm:col-span-2"
          hint="All lecture times are entered and shown in this zone. Set it before building the timetable: existing lectures keep their absolute time, so changing it later shifts the clock times shown."
        >
          <select name="timezone" defaultValue={s.timezone} className="input">
            {zones.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Send the reminder" hint="Minutes before a lecture starts. Goes to the lecturer and the class.">
          <input name="lead" type="number" required min={5} max={180} defaultValue={s.reminderLeadMinutes} className="input" />
        </Field>
        <Field label="Follow up after" hint="Minutes without a response before the lecturer is reminded again.">
          <input name="followUp" type="number" required min={1} max={120} defaultValue={s.followUpAfterMinutes} className="input" />
        </Field>
        <Field
          label="Alert the office after"
          hint="Minutes without a response before administrators are told. The lecture stays Awaiting Confirmation; it is never cancelled automatically."
        >
          <input name="escalate" type="number" required min={2} max={240} defaultValue={s.escalateAfterMinutes} className="input" />
        </Field>
        <Field
          label="Student email domain"
          hint="Optional. Only addresses at this domain can self-register, for example students.example.edu."
        >
          <input name="domain" maxLength={120} defaultValue={s.studentEmailDomain ?? ""} placeholder="Any address allowed" className="input" />
        </Field>

        <SubmitButton className="btn btn-primary sm:col-span-2 sm:justify-self-start">Save settings</SubmitButton>
      </ActionForm>

      <section className="mt-10">
        <SectionTitle>Automated reminder scheduler &amp; C++17 engine</SectionTitle>
        <div className="card grid gap-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">Shared PostgreSQL engine status</p>
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                cppBinary ? "bg-ok-soft text-ok" : "bg-idle-soft text-idle"
              }`}
            >
              {cppBinary ? "C++17 engine compiled and linked" : "Node.js scheduler active (compile cpp/ to enable C++17 engine)"}
            </span>
          </div>
          <p className="max-w-2xl text-sm leading-relaxed text-muted">
            SmartLecture checks upcoming lectures automatically every 30 seconds to send reminders, follow-ups and
            escalations. You can also trigger a check immediately below—when the C++17 binary in{" "}
            <code className="font-mono text-xs text-ink">cpp/</code> is compiled, the check runs directly through the
            C++17 PostgreSQL engine.
          </p>
          <ActionForm action="runSchedulerNow" className="grid gap-3">
            <SubmitButton className="btn btn-ghost justify-self-start">Run reminder check now</SubmitButton>
          </ActionForm>
        </div>
      </section>
    </>
  );
}
