import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/client";
import { Logo } from "@/components/icons";
import { Field } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Forgot password" };

export default async function ForgotPage() {
  if (await getCurrentUser()) redirect("/account");

  return (
    <main className="on-board min-h-dvh bg-board px-5 py-8 text-chalk lg:py-14">
      <div className="mx-auto max-w-lg">
        <Link href="/" className="inline-block rounded-lg">
          <Logo onBoard />
        </Link>
        <section className="on-paper mt-8 rounded-3xl bg-paper p-6 text-ink sm:p-8">
          <h1 className="font-display text-3xl font-semibold tracking-tight">Forgot your password?</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Enter the email you sign in with. The timetable office will confirm it is really you and give you a
            one-time reset code.
          </p>
          <ActionForm action="requestPasswordReset" resetOnSuccess className="mt-6 grid gap-4">
            <Field label="Institution email">
              <input name="email" type="email" required maxLength={160} autoComplete="username" className="input" />
            </Field>
            <SubmitButton className="btn btn-primary">Request a password reset</SubmitButton>
          </ActionForm>

          <ol className="mt-6 grid gap-2 border-t border-line pt-5 text-sm leading-snug text-muted">
            <li>
              <span className="font-semibold text-ink">1.</span> Send the request above.
            </li>
            <li>
              <span className="font-semibold text-ink">2.</span> See or call the timetable office with your ID. They
              will give you a reset code.
            </li>
            <li>
              <span className="font-semibold text-ink">3.</span> Enter the code on the{" "}
              <Link href="/reset" className="font-semibold text-ink underline underline-offset-4">
                Reset password
              </Link>{" "}
              page and choose a new password.
            </li>
          </ol>
          <p className="mt-6 text-sm text-muted">
            Remembered it?{" "}
            <Link href="/" className="font-semibold text-ink underline underline-offset-4">
              Back to sign in
            </Link>
          </p>
        </section>
      </div>
    </main>
  );
}