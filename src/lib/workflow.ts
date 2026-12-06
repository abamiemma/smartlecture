import { and, eq, isNull, ne } from "drizzle-orm";
import { lectures } from "@/db/schema";
import { getLecture, type LectureView, type Slot } from "./lectures";
import { adminIds, logEvent, notify, studentIds, type Exec } from "./notify";
import { fmtDayShort, fmtTime } from "./time";
import type { Role } from "./types";

/**
 * Status changes for a lecture. Each function updates the record, writes the
 * audit trail and notifies the people affected. Run them inside a transaction
 * so a status never changes without its notifications.
 */

export type Actor = { id: number; name: string; role: Role };

export const whenText = (l: { startsAt: Date; endsAt: Date }, tz: string) =>
  `${fmtDayShort(l.startsAt, tz)}, ${fmtTime(l.startsAt, tz)}ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“${fmtTime(l.endsAt, tz)}`;

const sentence = (s: string) => `${s.trim().replace(/[.\s]+$/, "")}.`;

export async function confirmLecture(ex: Exec, l: LectureView, actor: Actor, tz: string, at = new Date()) {
  const done = await ex
    .update(lectures)
    .set({ status: "confirmed", lecturerConfirmedAt: at, statusReason: null, updatedAt: at })
    .where(and(eq(lectures.id, l.id), ne(lectures.status, "cancelled"), isNull(lectures.lecturerConfirmedAt)))
    .returning({ id: lectures.id });
  if (!done.length) return false;
  await logEvent(
    ex,
    l.id,
    actor.id,
    "confirmed",
    actor.role === "admin"
      ? `${actor.name} confirmed on behalf of ${l.lecturerName}.`
      : `${actor.name} confirmed availability.`,
    at,
  );
  await notify(ex, await studentIds(ex, [l.classGroupId]), {
    lectureId: l.id,
    kind: "confirmed",
    title: `Confirmed: ${l.courseCode} at ${fmtTime(l.startsAt, tz)}`,
    body: `${l.lecturerName} has confirmed ${l.courseCode} ${l.courseTitle}. ${whenText(l, tz)} in ${l.venueName}.`,
    at,
  });
  return true;
}

export async function cancelLecture(
  ex: Exec,
  l: LectureView,
  actor: Actor,
  reason: string,
  proposed: Date | null,
  tz: string,
  at = new Date(),
) {
  const why = sentence(reason);
  const done = await ex
    .update(lectures)
    .set({
      status: "cancelled",
      statusReason: why,
      lecturerConfirmedAt: null,
      proposedStartsAt: proposed,
      proposalStatus: proposed ? "pending" : "none",
      updatedAt: at,
    })
    .where(and(eq(lectures.id, l.id), ne(lectures.status, "cancelled")))
    .returning({ id: lectures.id });
  if (!done.length) return false;

  const byLecturer = actor.role === "lecturer";
  const suggested = proposed ? `${fmtDayShort(proposed, tz)} at ${fmtTime(proposed, tz)}` : "";
  const what = `${l.courseCode} (${whenText(l, tz)})`;

  await logEvent(
    ex,
    l.id,
    actor.id,
    "cancelled",
    `${byLecturer ? `${actor.name} is unable to attend.` : `Cancelled by ${actor.name}.`} Reason: ${why}` +
      (proposed ? ` Suggested new time: ${suggested}, awaiting approval.` : ""),
    at,
  );
  await notify(ex, await studentIds(ex, [l.classGroupId]), {
    lectureId: l.id,
    kind: "cancelled",
    title: `Cancelled: ${l.courseCode} at ${fmtTime(l.startsAt, tz)}`,
    body:
      `${l.courseCode} ${l.courseTitle} (${whenText(l, tz)}, ${l.venueName}) will not take place. Reason: ${why}` +
      (proposed ? " A new time has been suggested and is awaiting approval." : ""),
    at,
  });
  if (byLecturer) {
    await notify(ex, await adminIds(ex), {
      lectureId: l.id,
      kind: proposed ? "proposal" : "cancelled",
      title: proposed ? `Reschedule request: ${l.courseCode}` : `Cancelled by lecturer: ${l.courseCode}`,
      body:
        `${actor.name} can't take ${what}. Reason: ${why}` +
        (proposed ? ` They suggest ${suggested}. Approve or decline the new time.` : ""),
      at,
    });
  } else {
    await notify(ex, [l.lecturerId], {
      lectureId: l.id,
      kind: "cancelled",
      title: `Your lecture was cancelled: ${l.courseCode}`,
      body: `${actor.name} cancelled ${what}. Reason: ${why} Students have been told.`,
      at,
    });
  }
  return true;
}

/**
 * Applies an edit to a lecture and works out what it means for its status:
 * a new start time is a reschedule, a new room is a venue change, anything
 * else is a plain update. Returns "unchanged" when nothing differs.
 */
export async function applyChange(
  ex: Exec,
  l: LectureView,
  actor: Actor,
  next: Slot,
  tz: string,
  at = new Date(),
  note = "",
): Promise<"unchanged" | "saved"> {
  const startChanged = next.startsAt.getTime() !== l.startsAt.getTime();
  const endChanged = next.endsAt.getTime() !== l.endsAt.getTime();
  const venueChanged = next.venueId !== l.venueId;
  const lecturerChanged = next.lecturerId !== l.lecturerId;
  const courseChanged = next.courseId !== l.courseId;
  const groupChanged = next.classGroupId !== l.classGroupId;
  const onlineChanged = (next.onlineUrl ?? null) !== (l.onlineUrl ?? null);
  if (!startChanged && !endChanged && !venueChanged && !lecturerChanged && !courseChanged && !groupChanged && !onlineChanged) {
    return "unchanged";
  }

  let status = l.status;
  const patch: Partial<typeof lectures.$inferInsert> = {
    courseId: next.courseId,
    lecturerId: next.lecturerId,
    classGroupId: next.classGroupId,
    venueId: next.venueId,
    startsAt: next.startsAt,
    endsAt: next.endsAt,
    onlineUrl: next.onlineUrl,
    updatedAt: at,
  };
  if (startChanged) {
    // A new time needs a fresh reminder and a fresh confirmation.
    status = "rescheduled";
    patch.originalStartsAt = l.originalStartsAt ?? l.startsAt;
    patch.reminderSentAt = null;
    patch.followUpSentAt = null;
    patch.escalatedAt = null;
    patch.lecturerConfirmedAt = null;
    patch.statusReason = null;
    patch.proposedStartsAt = null;
    patch.proposalStatus = "none";
  } else {
    // While a confirmation is outstanding the status stays "awaiting" so follow-ups keep running.
    if (venueChanged && l.status !== "awaiting") status = "venue_changed";
    if (lecturerChanged) {
      patch.lecturerConfirmedAt = null;
      patch.followUpSentAt = null;
      patch.escalatedAt = null;
      if (l.reminderSentAt) {
        status = "awaiting";
        patch.reminderSentAt = at;
      } else if (status === "confirmed") {
        status = "scheduled";
      }
    }
  }
  if (venueChanged) patch.previousVenueId = l.venueId;
  patch.status = status;

  await ex.update(lectures).set(patch).where(eq(lectures.id, l.id));
  const n = await getLecture(l.id, ex);
  if (!n) return "unchanged";

  const parts: string[] = [];
  if (startChanged) parts.push(`moved from ${whenText(l, tz)} to ${whenText(n, tz)}`);
  else if (endChanged) parts.push(`time is now ${fmtTime(n.startsAt, tz)}ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“${fmtTime(n.endsAt, tz)}`);
  if (venueChanged) parts.push(`venue changed from ${l.venueName} to ${n.venueName}`);
  if (lecturerChanged) parts.push(`lecturer changed from ${l.lecturerName} to ${n.lecturerName}`);
  if (courseChanged) parts.push(`course changed from ${l.courseCode} to ${n.courseCode}`);
  if (groupChanged) parts.push(`class group changed from ${l.groupName} to ${n.groupName}`);

  const kind = startChanged ? "rescheduled" : venueChanged ? "venue_changed" : "update";
  const title = startChanged
    ? `Rescheduled: ${n.courseCode} is now ${fmtDayShort(n.startsAt, tz)} at ${fmtTime(n.startsAt, tz)}`
    : venueChanged
      ? `Venue changed: ${n.courseCode} is now in ${n.venueName}`
      : `Updated: ${n.courseCode} on ${fmtDayShort(n.startsAt, tz)}`;

  await logEvent(ex, l.id, actor.id, kind, `${actor.name} updated this lecture: ${parts.join("; ")}.${note}`, at);

  const recipients = [
    ...(await studentIds(ex, [...new Set([l.classGroupId, n.classGroupId])])),
    l.lecturerId,
    n.lecturerId,
  ].filter((id) => id !== actor.id);
  await notify(ex, recipients, {
    lectureId: l.id,
    kind,
    title,
    body: `${n.courseCode} ${n.courseTitle}: ${parts.join("; ")}. It is now ${whenText(n, tz)} in ${n.venueName} with ${n.lecturerName}.`,
    at,
  });
  return "saved";
}

export async function reinstateLecture(ex: Exec, l: LectureView, actor: Actor, tz: string, at = new Date()) {
  const done = await ex
    .update(lectures)
    .set({
      status: "scheduled",
      statusReason: null,
      lecturerConfirmedAt: null,
      reminderSentAt: null,
      followUpSentAt: null,
      escalatedAt: null,
      proposedStartsAt: null,
      proposalStatus: "none",
      updatedAt: at,
    })
    .where(and(eq(lectures.id, l.id), eq(lectures.status, "cancelled")))
    .returning({ id: lectures.id });
  if (!done.length) return false;
  await logEvent(ex, l.id, actor.id, "reinstated", `Reinstated by ${actor.name}.`, at);
  await notify(ex, [...(await studentIds(ex, [l.classGroupId])), l.lecturerId], {
    lectureId: l.id,
    kind: "update",
    title: `Back on: ${l.courseCode} at ${fmtTime(l.startsAt, tz)}`,
    body: `${l.courseCode} ${l.courseTitle} will take place after all: ${whenText(l, tz)} in ${l.venueName}. The lecturer will be asked to confirm before the start.`,
    at,
  });
  return true;
}

export async function declineProposal(ex: Exec, l: LectureView, actor: Actor, tz: string, at = new Date()) {
  const done = await ex
    .update(lectures)
    .set({ proposalStatus: "declined", updatedAt: at })
    .where(and(eq(lectures.id, l.id), eq(lectures.proposalStatus, "pending")))
    .returning({ id: lectures.id });
  if (!done.length) return false;
  await logEvent(
    ex,
    l.id,
    actor.id,
    "proposal_declined",
    `${actor.name} declined the suggested new time. The lecture remains cancelled.`,
    at,
  );
  await notify(ex, [l.lecturerId], {
    lectureId: l.id,
    kind: "update",
    title: `New time not approved: ${l.courseCode}`,
    body: `The time you suggested for ${l.courseCode} (${whenText(l, tz)}) was not approved. The lecture remains cancelled; contact the timetable office to arrange another slot.`,
    at,
  });
  return true;
}
