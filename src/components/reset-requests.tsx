import { and, asc, eq, gt, or } from "drizzle-orm";
import { ActionForm, SubmitButton } from "@/components/client";
import { db } from "@/db";
import { passwordResets, users } from "@/db/schema";
import { getSettings } from "@/lib/settings";
import { fmtStamp } from "@/lib/time";
import { ROLE_LABEL } from "@/lib/types";

/** Forgotten-password requests waiting for the timetable office. Shown on the People page. */
export default async function ResetRequests() {
  const now = new Date();
  const tz = (await getSettings()).timezone;
  const rows = await db
    .select({
      id: passwordResets.id,
      status: passwordResets.status,
      expiresAt: passwordResets.expiresAt,
      createdAt: passwordResets.createdAt,
      name: users.name,
      email: users.email,
      role: users.role,
      identifier: users.identifier,
    })
    .from(passwordResets)
    .innerJoin(users, eq(users.id, passwordResets.userId))
    .where(
      or(
        eq(passwordResets.status, "pending"),
        and(eq(passwordResets.status, "approved"), gt(passwordResets.expiresAt, now)),
      ),
    )
    .orderBy(asc(passwordResets.id));

  if (!rows.length) return null;

  return (
    <section className="card mb-8 border-wait p-5">
      <p className="eyebrow !text-wait">Password reset requests</p>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        Check the person&apos;s ID card or speak to them directly before issuing a code. Never send a code to someone
        you have not identified.
      </p>
      <ul className="mt-3 divide-y divide-line">
        {rows.map((r) => {
          const issued = r.status === "approved";
          return (
            <li key={r.id} className="py-3.5">
              <p className="flex flex-wrap items-center gap-2 leading-snug">
                <span className="font-semibold">{r.name}</span>
                <span className="rounded-full bg-idle-soft px-2 py-0.5 text-[11px] font-semibold text-idle">
                  {ROLE_LABEL[r.role]}
                </span>
              </p>
              <p className="mt-0.5 text-sm text-muted">
                {r.email}
                {r.identifier ? ` · ${r.identifier}` : ""} · requested {fmtStamp(r.createdAt, tz, now)}
              </p>
              {issued && r.expiresAt && (
                <p className="mt-1 text-[13px] font-medium text-move">
                  A code has been issued. It expires {fmtStamp(r.expiresAt, tz, now)}.
                </p>
              )}
              <ActionForm action="resolvePasswordReset" className="mt-3 grid gap-2">
                <input type="hidden" name="requestId" value={r.id} />
                <div className="flex flex-wrap gap-2">
                  <SubmitButton name="decision" value="approve" className="btn btn-primary btn-sm">
                    {issued ? "Issue a new code" : "I've confirmed who this is: issue code"}
                  </SubmitButton>
                  <SubmitButton name="decision" value="decline" className="btn btn-ghost btn-sm">
                    {issued ? "Cancel request" : "Decline"}
                  </SubmitButton>
                </div>
              </ActionForm>
            </li>
          );
        })}
      </ul>
    </section>
  );
}