import type { LectureView } from "@/lib/lectures";
import { ActionForm, SubmitButton } from "./client";
import { Icon } from "./icons";
import { Field } from "./ui";

/** The lecturer's two answers: "I'll be there" in one tap, or "I can't" with a reason. */
export function RespondPanel({ l, today }: { l: LectureView; today: string }) {
  return (
    <div className="flex flex-wrap items-start gap-3">
      {!l.lecturerConfirmedAt && (
        <ActionForm action="confirmAvailability" className="grid w-full gap-3 sm:w-auto">
          <input type="hidden" name="lectureId" value={l.id} />
          <SubmitButton className="btn btn-primary w-full sm:w-auto sm:justify-self-start">
            <Icon name="check" />
            Confirm availability
          </SubmitButton>
        </ActionForm>
      )}
      <details className="w-full sm:w-auto sm:open:w-full">
        <summary className="btn btn-ghost w-full sm:w-auto">
          <Icon name="x" />
          I&apos;m unable to attend
        </summary>
        <ActionForm action="reportUnavailable" className="mt-4 grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="lectureId" value={l.id} />
          <Field label="Reason (your students will see this)" className="sm:col-span-2">
            <textarea name="reason" required minLength={3} maxLength={300} rows={2} className="input" />
          </Field>
          <Field label="Suggest another date (optional)">
            <input type="date" name="altDate" min={today} className="input" />
          </Field>
          <Field label="Start time">
            <input type="time" name="altTime" className="input" />
          </Field>
          <p className="text-[13px] leading-snug text-muted sm:col-span-2">
            The lecture is cancelled straight away and the class is told. If you suggest another time, the timetable
            office decides whether to approve it.
          </p>
          <SubmitButton className="btn btn-danger sm:col-span-2 sm:justify-self-start">
            Cancel this lecture and tell students
          </SubmitButton>
        </ActionForm>
      </details>
    </div>
  );
}
