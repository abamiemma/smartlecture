import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { requireRole, requireUser } from "@/lib/auth";
import { getLecture } from "@/lib/lectures";
import { getSettings } from "@/lib/settings";
import { zonedToUtc } from "@/lib/time";
import type { FormState } from "@/lib/types";
import { cancelLecture, confirmLecture } from "@/lib/workflow";

/** Loads a lecture only if it is assigned to the signed-in lecturer. */
async function ownLecture(data: FormData) {
  const user = await requireRole("lecturer");
  const id = Number(data.get("lectureId"));
  const l = Number.isInteger(id) ? await getLecture(id) : undefined;
  return { user, l: l && l.lecturerId === user.id ? l : undefined };
}

export async function confirmAvailability(_: FormState, data: FormData): Promise<FormState> {
  const { user, l } = await ownLecture(data);
  if (!l) return { error: "That lecture isn't assigned to you." };
  const now = new Date();
  if (l.status === "cancelled") return { error: "This lecture has been cancelled. Ask the timetable office to reinstate it." };
  if (l.endsAt <= now) return { error: "This lecture has already ended." };
  if (l.lecturerConfirmedAt) return { ok: "You've already confirmed this lecture." };

  const s = await getSettings();
  const done = await db.transaction((tx) => confirmLecture(tx, l, user, s.timezone, now));
  revalidatePath("/", "layout");
  return done
    ? { ok: "Confirmed. Your students have been told." }
    : { error: "The lecture changed while you were responding. Check its current status." };
}

export async function reportUnavailable(_: FormState, data: FormData): Promise<FormState> {
  const { user, l } = await ownLecture(data);
  if (!l) return { error: "That lecture isn't assigned to you." };
  const now = new Date();
  if (l.status === "cancelled") return { error: "This lecture is already cancelled." };
  if (l.endsAt <= now) return { error: "This lecture has already ended." };

  const reason = String(data.get("reason") ?? "").trim();
  if (reason.length < 3) return { error: "Give a short reason so students know why the lecture is off." };
  if (reason.length > 300) return { error: "Keep the reason under 300 characters." };

  const s = await getSettings();
  const altDate = String(data.get("altDate") ?? "").trim();
  const altTime = String(data.get("altTime") ?? "").trim();
  let proposed: Date | null = null;
  if (altDate || altTime) {
    if (!altDate || !altTime) return { error: "To suggest another time, fill in both the date and the start time." };
    proposed = zonedToUtc(altDate, altTime, s.timezone);
    if (!proposed) return { error: "The suggested date or time isn't valid." };
    if (proposed <= now) return { error: "The suggested time must be in the future." };
  }

  const done = await db.transaction((tx) => cancelLecture(tx, l, user, reason, proposed, s.timezone, now));
  revalidatePath("/", "layout");
  if (!done) return { error: "The lecture changed while you were responding. Check its current status." };
  return {
    ok: proposed
      ? "Students have been told the lecture is off. Your suggested time has gone to the timetable office for approval."
      : "Students have been told the lecture is off.",
  };
}

export async function markAllRead(): Promise<FormState> {
  const user = await requireUser();
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)));
  return { ok: "Marked as read." };
}
