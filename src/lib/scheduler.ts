import { and, eq, gt, isNotNull, isNull, lte, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { lectures } from "@/db/schema";
import { getLecture, type LectureView } from "./lectures";
import { adminIds, logEvent, notify, studentIds, type Exec } from "./notify";
import { loadSettings } from "./settings";
import { fmtTime } from "./time";
import { whenText } from "./workflow";

/**
 * The notification scheduler. Every tick it:
 *   1. sends the reminder for lectures that have reached the lead time (30 minutes by default)
 *      and marks unconfirmed ones "Awaiting Confirmation";
 *   2. sends a follow-up to lecturers who still have not answered;
 *   3. escalates to the timetable office. Silence is never treated as a cancellation.
 * Each step claims its rows with a single UPDATE … RETURNING inside a transaction,
 * so overlapping ticks (or several server instances) cannot send anything twice.
 */

export async function announceReminder(ex: Exec, l: LectureView, tz: string, lead: number, at: Date) {
  const mins = Math.max(1, Math.round((l.startsAt.getTime() - at.getTime()) / 60000));
  const confirmed = !!l.lecturerConfirmedAt;
  const where = `${whenText(l, tz)} in ${l.venueName}`;
  await notify(ex, [l.lecturerId], {
    lectureId: l.id,
    kind: confirmed ? "reminder" : "confirm_request",
    title: confirmed
      ? `Reminder: ${l.courseCode} starts in ${mins} min`
      : `Please confirm: ${l.courseCode} starts in ${mins} min`,
    body: confirmed
      ? `${where} with ${l.groupName}. You have already confirmed.`
      : `${where} with ${l.groupName}. Confirm that you will take it, or report that you can't attend.`,
    at,
  });
  const students = await notify(ex, await studentIds(ex, [l.classGroupId]), {
    lectureId: l.id,
    kind: "reminder",
    title: `Reminder: ${l.courseCode} starts in ${mins} min`,
    body: `${l.courseCode} ${l.courseTitle}, ${where} with ${l.lecturerName}. ${
      confirmed
        ? "The lecturer has confirmed."
        : "Awaiting the lecturer's confirmation. You'll be told as soon as they respond."
    }`,
    at,
  });
  await logEvent(
    ex,
    l.id,
    null,
    "reminder",
    `${lead}-minute reminder sent to ${l.lecturerName} and ${students} student${students === 1 ? "" : "s"}.`,
    at,
  );
}

export async function announceFollowUp(ex: Exec, l: LectureView, tz: string, at: Date) {
  await notify(ex, [l.lecturerId], {
    lectureId: l.id,
    kind: "confirm_request",
    title: `Second reminder: please confirm ${l.courseCode}`,
    body: `Students are waiting to hear whether ${l.courseCode} at ${fmtTime(l.startsAt, tz)} in ${l.venueName} will take place.`,
    at,
  });
  await logEvent(ex, l.id, null, "follow_up", `No response yet. Follow-up reminder sent to ${l.lecturerName}.`, at);
}

export async function announceEscalation(ex: Exec, l: LectureView, tz: string, at: Date) {
  await notify(ex, await adminIds(ex), {
    lectureId: l.id,
    kind: "escalation",
    title: `No response: ${l.courseCode} at ${fmtTime(l.startsAt, tz)}`,
    body: `${l.lecturerName} has not responded to two reminders for ${l.courseCode} ${l.courseTitle} (${whenText(l, tz)}, ${l.venueName}, ${l.groupName}). It is still marked Awaiting Confirmation.`,
    at,
  });
  await notify(ex, await studentIds(ex, [l.classGroupId]), {
    lectureId: l.id,
    kind: "escalation",
    title: `Still awaiting confirmation: ${l.courseCode}`,
    body: `${l.lecturerName} hasn't responded yet and the timetable office has been alerted. The lecture has not been cancelled.`,
    at,
  });
  await logEvent(ex, l.id, null, "escalated", "Still no response. Escalated to the timetable office.", at);
}

export async function runTick(now = new Date()) {
  const s = await loadSettings();
  const tz = s.timezone;
  const result = { reminders: 0, followUps: 0, escalations: 0 };
  const minutesAgo = (m: number) => new Date(now.getTime() - m * 60000);

  await db.transaction(async (tx) => {
    const due = await tx
      .update(lectures)
      .set({
        reminderSentAt: now,
        status: sql`case when ${lectures.lecturerConfirmedAt} is null then 'awaiting'::lecture_status else ${lectures.status} end`,
        updatedAt: now,
      })
      .where(
        and(
          isNull(lectures.reminderSentAt),
          ne(lectures.status, "cancelled"),
          lte(lectures.startsAt, new Date(now.getTime() + s.reminderLeadMinutes * 60000)),
          gt(lectures.startsAt, now),
        ),
      )
      .returning({ id: lectures.id });
    for (const { id } of due) {
      const l = await getLecture(id, tx);
      if (l) await announceReminder(tx, l, tz, s.reminderLeadMinutes, now);
    }
    result.reminders = due.length;

    const unanswered = and(
      eq(lectures.status, "awaiting"),
      isNotNull(lectures.reminderSentAt),
      gt(lectures.endsAt, now),
    );

    const followUps = await tx
      .update(lectures)
      .set({ followUpSentAt: now })
      .where(
        and(
          unanswered,
          isNull(lectures.followUpSentAt),
          lte(lectures.reminderSentAt, minutesAgo(s.followUpAfterMinutes)),
        ),
      )
      .returning({ id: lectures.id });
    for (const { id } of followUps) {
      const l = await getLecture(id, tx);
      if (l) await announceFollowUp(tx, l, tz, now);
    }
    result.followUps = followUps.length;

    const escalations = await tx
      .update(lectures)
      .set({ escalatedAt: now })
      .where(
        and(unanswered, isNull(lectures.escalatedAt), lte(lectures.reminderSentAt, minutesAgo(s.escalateAfterMinutes))),
      )
      .returning({ id: lectures.id });
    for (const { id } of escalations) {
      const l = await getLecture(id, tx);
      if (l) await announceEscalation(tx, l, tz, now);
    }
    result.escalations = escalations.length;
  });

  if (result.reminders || result.followUps || result.escalations) {
    console.log(
      `[scheduler] ${now.toISOString()} reminders=${result.reminders} followUps=${result.followUps} escalations=${result.escalations}`,
    );
  }
  return result;
}

const state = globalThis as typeof globalThis & {
  __slTimer?: ReturnType<typeof setInterval>;
  __slRunning?: boolean;
  __slLastRun?: number;
};

/** Runs a tick unless one is in flight. Failures are logged and retried on the next tick. */
export async function safeTick() {
  if (state.__slRunning) return;
  state.__slRunning = true;
  state.__slLastRun = Date.now();
  try {
    await runTick();
  } catch (err) {
    console.error("[scheduler] tick failed; will retry on the next tick", err);
  } finally {
    state.__slRunning = false;
  }
}

/** Called from page polls as a safety net in case the timer is not running on this host. */
export async function tickIfStale(maxAgeMs = 45_000) {
  if (Date.now() - (state.__slLastRun ?? 0) > maxAgeMs) await safeTick();
}

export function startScheduler(intervalMs = 30_000) {
  if (state.__slTimer) return;
  state.__slTimer = setInterval(() => void safeTick(), intervalMs);
  state.__slTimer.unref?.();
  void safeTick();
  console.log(`[scheduler] started, checking every ${intervalMs / 1000}s`);
}
