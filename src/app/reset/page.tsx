import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/client";
import { Logo } from "@/components/icons";
import { Field } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Reset password" };

export default async function ResetPage() {
  if (await getCurrentUser()) redirect("/account");

  return (
    <main className="on-board min-h-dvh bg-board px-5 py-8 text-chalk lg:py-14">
      <div className="mx-auto max-w-lg">
        <Link href="/" className="inline-block rounded-lg">
          <Logo onBoard />
        </Link>
        <section className="on-paper mt-8 rounded-3xl bg-paper p-6 text-ink sm:p-8">
          <h1 className="font-display text-3xl font-semibold tracking-tight">Reset your password</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Enter the reset code the timetable office gave you, then choose a new password.
          </p>
          <ActionForm action="resetPassword" className="mt-6 grid gap-4 sm:grid-cols-2">
            <Field label="Institution email" className="sm:col-span-2">
              <input name="email" type="email" required maxLength={160} autoComplete="username" className="input" />
            </Field>
            <Field label="Reset code" className="sm:col-span-2" hint="8 characters, for example ABCD-2345">
              <input
                name="code"
                required
                maxLength={12}
                autoComplete="one-time-code"
                autoCapitalize="characters"
                spellCheck={false}
                className="input font-mono tracking-widest uppercase"
              />
            </Field>
            <Field label="New password" hint="At least 8 characters">
              <input name="password" type="password" required minLength={8} autoComplete="new-password" className="input" />
            </Field>
            <Field label="Repeat new password">
              <input name="confirm" type="password" required minLength={8} autoComplete="new-password" className="input" />
            </Field>
            <SubmitButton className="btn btn-primary sm:col-span-2">Set new password and sign in</SubmitButton>
          </ActionForm>
          <p className="mt-6 text-sm text-muted">
            No code yet?{" "}
            <Link href="/forgot" className="font-semibold text-ink underline underline-offset-4">
              Request a password reset
            </Link>
          </p>
        </section>
      </div>
    </main>
  );
}