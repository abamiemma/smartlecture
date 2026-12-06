import { revalidatePath } from "next/cache";
import { and, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { announcements, classGroups, courses, lectures, sessions, settings, users, venues } from "@/db/schema";
import { hashPassword, requireRole } from "@/lib/auth";
import { conflictMessage, findConflicts, getLecture, type Slot } from "@/lib/lectures";
import { runCppSchedulerTick } from "@/lib/cpp-engine";
import { logEvent, notify, studentIds, type Exec } from "@/lib/notify";
import { runTick } from "@/lib/scheduler";
import { getSettings } from "@/lib/settings";
import { addDays, dayLabel, fmtDayShort, fmtTime, isValidTimeZone, weekStart, zonedToUtc } from "@/lib/time";
import type { FormState, Role } from "@/lib/types";
import {
  applyChange,
  cancelLecture,
  confirmLecture,
  declineProposal,
  reinstateLecture,
  whenText,
  type Actor,
} from "@/lib/workflow";

/** Thrown inside a transaction to roll it back and show the message to the user. */
class UserError extends Error {}

const str = (data: FormData, key: string) => String(data.get(key) ?? "").trim();
const id = (data: FormData, key: string) => {
  const n = Number(data.get(key));
  return Number.isInteger(n) && n > 0 ? n : null;
};
const refresh = () => revalidatePath("/", "layout");
const isUnique = (e: unknown) => {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code === "23505" || err?.cause?.code === "23505";
};
const HOUR = 3600_000;

/* ───────────────────────── Timetable ───────────────────────── */

async function readSlot(data: FormData, tz: string): Promise<Slot | string> {
  const courseId = id(data, "courseId");
  const lecturerId = id(data, "lecturerId");
  const classGroupId = id(data, "classGroupId");
  const venueId = id(data, "venueId");
  if (!courseId || !lecturerId || !classGroupId || !venueId) {
    return "Choose a course, lecturer, class group and venue.";
  }
  const startsAt = zonedToUtc(str(data, "date"), str(data, "start"), tz);
  const endsAt = zonedToUtc(str(data, "date"), str(data, "end"), tz);
  if (!startsAt || !endsAt) return "Enter a valid date, start time and end time.";
  if (endsAt <= startsAt) return "The end time must be after the start time.";
  if (endsAt.getTime() - startsAt.getTime() > 8 * HOUR) return "A lecture can't be longer than 8 hours.";
  const [lecturer] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, lecturerId), eq(users.role, "lecturer"), eq(users.active, true)));
  if (!lecturer) return "Choose an active lecturer.";
  const onlineRaw = str(data, "onlineUrl");
  if (onlineRaw && !/^https?:\/\/\S{1,500}$/.test(onlineRaw)) {
    return "The online meeting link must start with http:// or https://.";
  }
  return { courseId, lecturerId, classGroupId, venueId, startsAt, endsAt, onlineUrl: onlineRaw || null };
}

async function insertLecture(tx: Exec, slot: Slot, actor: Actor, tz: string, now: Date, prefix = "") {
  const conflicts = await findConflicts(tx, slot);
  if (conflicts.length) {
    throw new UserError(`${prefix}${conflictMessage(conflicts, slot, tz)}. Nothing was saved.`);
  }
  const [row] = await tx.insert(lectures).values(slot).returning({ id: lectures.id });
  await logEvent(tx, row.id, actor.id, "created", `Added to the timetable by ${actor.name}.`, now);
  // Short-notice additions are announced; a term's worth of entries is not.
  if (slot.startsAt.getTime() - now.getTime() < 48 * HOUR) {
    const l = await getLecture(row.id, tx);
    if (!l) return;
    await notify(tx, [...(await studentIds(tx, [slot.classGroupId])), slot.lecturerId], {
      lectureId: l.id,
      kind: "update",
      title: `New lecture: ${l.courseCode} ${dayLabel(l.startsAt, tz, now).toLowerCase()} at ${fmtTime(l.startsAt, tz)}`,
      body: `${l.courseCode} ${l.courseTitle} has been added to the timetable: ${whenText(l, tz)} in ${l.venueName} with ${l.lecturerName}.`,
      at: now,
    });
  }
}

export async function createLectures(_: FormState, data: FormData): Promise<FormState> {
  const user = await requireRole("admin");
  const tz = (await getSettings()).timezone;
  const slot = await readSlot(data, tz);
  if (typeof slot === "string") return { error: slot };
  const now = new Date();
  if (slot.startsAt <= now) return { error: "The lecture must start in the future." };

  const weeks = Math.min(16, Math.max(1, Math.floor(Number(data.get("weeks")) || 1)));
  const date = str(data, "date");
  const slots: Slot[] = [];
  for (let i = 0; i < weeks; i++) {
    const day = addDays(date, i * 7);
    const startsAt = zonedToUtc(day, str(data, "start"), tz);
    const endsAt = zonedToUtc(day, str(data, "end"), tz);
    if (startsAt && endsAt) slots.push({ ...slot, startsAt, endsAt });
  }

  try {
    await db.transaction(async (tx) => {
      for (const s of slots) await insertLecture(tx, s, user, tz, now, `Clash on ${fmtDayShort(s.startsAt, tz)}: `);
    });
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    throw e;
  }
  refresh();
  return { redirect: `/timetable?week=${weekStart(date)}&added=${slots.length}` };
}

/** CSV import: course_code, lecturer_email, class_group, venue, date, start, end. All rows or none. */
export async function importLectures(_: FormState, data: FormData): Promise<FormState> {
  const user = await requireRole("admin");
  const tz = (await getSettings()).timezone;
  const lines = str(data, "csv")
    .split(/\r?\n/)
    .map((line, i) => ({ n: i + 1, cells: line.split(",").map((c) => c.trim().replace(/^"|"$/g, "")) }))
    .filter((l) => l.cells.some(Boolean) && l.cells[0].toLowerCase() !== "course_code");
  if (!lines.length) return { error: "Paste at least one timetable row." };
  if (lines.length > 500) return { error: "Import up to 500 rows at a time." };

  const [cs, ls, gs, vs] = await Promise.all([
    db.select().from(courses),
    db.select().from(users).where(and(eq(users.role, "lecturer"), eq(users.active, true))),
    db.select().from(classGroups),
    db.select().from(venues),
  ]);
  const same = (a: string, b: string) => a.toLowerCase().replace(/\s+/g, " ") === b.toLowerCase().replace(/\s+/g, " ");
  const now = new Date();
  const errors: string[] = [];
  const slots: { n: number; slot: Slot }[] = [];

  for (const { n, cells } of lines) {
    if (cells.length !== 7) {
      errors.push(`Line ${n}: expected 7 columns, found ${cells.length}.`);
      continue;
    }
    const [code, email, group, venue, date, start, end] = cells;
    const course = cs.find((c) => same(c.code, code));
    const lecturer = ls.find((l) => same(l.email, email));
    const classGroup = gs.find((g) => same(g.name, group));
    const room = vs.find((v) => same(v.name, venue));
    const startsAt = zonedToUtc(date, start, tz);
    const endsAt = zonedToUtc(date, end, tz);
    const problem = !course
      ? `unknown course code "${code}"`
      : !lecturer
        ? `no active lecturer with email "${email}"`
        : !classGroup
          ? `unknown class group "${group}"`
          : !room
            ? `unknown venue "${venue}"`
            : !startsAt || !endsAt
              ? "date must be YYYY-MM-DD and times HH:MM"
              : endsAt <= startsAt
                ? "end time must be after start time"
                : startsAt <= now
                  ? "start time is in the past"
                  : null;
    if (problem) {
      errors.push(`Line ${n}: ${problem}.`);
      continue;
    }
    slots.push({
      n,
      slot: {
        courseId: course!.id,
        lecturerId: lecturer!.id,
        classGroupId: classGroup!.id,
        venueId: room!.id,
        startsAt: startsAt!,
        endsAt: endsAt!,
      },
    });
  }
  if (errors.length) {
    const more = errors.length > 6 ? ` …and ${errors.length - 6} more.` : "";
    return { error: `${errors.slice(0, 6).join(" ")}${more} Nothing was imported.` };
  }

  try {
    await db.transaction(async (tx) => {
      for (const { n, slot } of slots) await insertLecture(tx, slot, user, tz, now, `Line ${n}: `);
    });
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    throw e;
  }
  refresh();
  return { ok: `Imported ${slots.length} lecture${slots.length === 1 ? "" : "s"}.` };
}

export async function updateLecture(_: FormState, data: FormData): Promise<FormState> {
  const user = await requireRole("admin");
  const tz = (await getSettings()).timezone;
  const lectureId = id(data, "lectureId");
  const l = lectureId ? await getLecture(lectureId) : undefined;
  if (!l) return { error: "That lecture no longer exists." };
  const slot = await readSlot(data, tz);
  if (typeof slot === "string") return { error: slot };

  const now = new Date();
  const moved = slot.startsAt.getTime() !== l.startsAt.getTime();
  if (moved && slot.startsAt <= now) return { error: "The new start time must be in the future." };
  if (l.status === "cancelled" && !moved) {
    return { error: "This lecture is cancelled. Reinstate it first, or give it a new date or time to reschedule it." };
  }

  try {
    const result = await db.transaction(async (tx) => {
      const conflicts = await findConflicts(tx, slot, l.id);
      if (conflicts.length) throw new UserError(`${conflictMessage(conflicts, slot, tz)}. Nothing was changed.`);
      return applyChange(tx, l, user, slot, tz, now);
    });
    refresh();
    return result === "saved"
      ? { ok: "Saved. The class and the lecturer have been notified." }
      : { ok: "No changes to save." };
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    throw e;
  }
}

export async function cancelByOffice(_: FormState, data: FormData): Promise<FormState> {
  const user = await requireRole("admin");
  const tz = (await getSettings()).timezone;
  const lectureId = id(data, "lectureId");
  const l = lectureId ? await getLecture(lectureId) : undefined;
  if (!l) return { error: "That lecture no longer exists." };
  const reason = str(data, "reason");
  if (reason.length < 3 || reason.length > 300) return { error: "Give a short reason (up to 300 characters)." };
  if (l.endsAt <= new Date()) return { error: "This lecture has already ended." };
  const done = await db.transaction((tx) => cancelLecture(tx, l, user, reason, null, tz));
  refresh();
  return done ? { ok: "Cancelled. The class and the lecturer have been notified." } : { error: "This lecture is already cancelled." };
}

export async function reinstate(_: FormState, data: FormData): Promise<FormState> {
  const user = await requireRole("admin");
  const tz = (await getSettings()).timezone;
  const lectureId = id(data, "lectureId");
  const l = lectureId ? await getLecture(lectureId) : undefined;
  if (!l) return { error: "That lecture no longer exists." };
  if (l.startsAt <= new Date()) return { error: "The start time has passed. Reschedule the lecture to a new time instead." };
  try {
    const done = await db.transaction(async (tx) => {
      const conflicts = await findConflicts(tx, l, l.id);
      if (conflicts.length) throw new UserError(`Can't reinstate: ${conflictMessage(conflicts, l, tz)}.`);
      return reinstateLecture(tx, l, user, tz);
    });
    refresh();
    return done ? { ok: "Reinstated. The class and the lecturer have been notified." } : { error: "This lecture isn't cancelled." };
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    throw e;
  }
}

/** Used when a lecturer answers by phone or in person after an escalation. */
export async function confirmOnBehalf(_: FormState, data: FormData): Promise<FormState> {
  const user = await requireRole("admin");
  const tz = (await getSettings()).timezone;
  const lectureId = id(data, "lectureId");
  const l = lectureId ? await getLecture(lectureId) : undefined;
  if (!l) return { error: "That lecture no longer exists." };
  if (l.endsAt <= new Date()) return { error: "This lecture has already ended." };
  const done = await db.transaction((tx) => confirmLecture(tx, l, user, tz));
  refresh();
  return done ? { ok: "Marked as confirmed. The class has been notified." } : { error: "This lecture is cancelled or already confirmed." };
}

export async function resolveProposal(_: FormState, data: FormData): Promise<FormState> {
  const user = await requireRole("admin");
  const tz = (await getSettings()).timezone;
  const lectureId = id(data, "lectureId");
  const l = lectureId ? await getLecture(lectureId) : undefined;
  if (!l || l.proposalStatus !== "pending" || !l.proposedStartsAt) {
    return { error: "This request has already been dealt with." };
  }
  const now = new Date();

  if (str(data, "decision") !== "approve") {
    await db.transaction((tx) => declineProposal(tx, l, user, tz, now));
    refresh();
    return { ok: "Declined. The lecture stays cancelled and the lecturer has been told." };
  }

  if (l.proposedStartsAt <= now) {
    return { error: "The suggested time has already passed. Decline it, or edit the lecture to choose another slot." };
  }
  const slot: Slot = {
    courseId: l.courseId,
    lecturerId: l.lecturerId,
    classGroupId: l.classGroupId,
    venueId: l.venueId,
    startsAt: l.proposedStartsAt,
    endsAt: new Date(l.proposedStartsAt.getTime() + (l.endsAt.getTime() - l.startsAt.getTime())),
  };
  try {
    await db.transaction(async (tx) => {
      const conflicts = await findConflicts(tx, slot, l.id);
      if (conflicts.length) {
        throw new UserError(
          `Can't approve this time: ${conflictMessage(conflicts, slot, tz)}. Edit the lecture to choose another slot or venue, or decline.`,
        );
      }
      await applyChange(tx, l, user, slot, tz, now, " The lecturer's suggested time was approved.");
    });
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    throw e;
  }
  refresh();
  return { ok: "Approved. The lecture has been rescheduled and the class notified." };
}

/* ───────────────────────── People ───────────────────────── */

export async function saveUser(_: FormState, data: FormData): Promise<FormState> {
  // OWNER-GUARD: the main administrator's account can only be changed by the main administrator.
  {
    const targetId = id(data, "userId");
    if (targetId) {
      const [target] = await db.select({ isOwner: users.isOwner }).from(users).where(eq(users.id, targetId));
      const me = await requireRole("admin");
      if (target?.isOwner && targetId !== me.id) {
        return { error: "Only the main administrator can change the main administrator's account." };
      }
    }
  }
  const admin = await requireRole("admin");
  const userId = id(data, "userId");
  const name = str(data, "name");
  const email = str(data, "email").toLowerCase();
  const role = str(data, "role") as Role;
  const identifier = str(data, "identifier") || null;
  const password = String(data.get("password") ?? "");
  const groupId = id(data, "classGroupId");

  if (name.length < 2 || name.length > 80) return { error: "Enter the person's full name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) return { error: "Enter a valid email address." };
  if (!["student", "lecturer", "admin"].includes(role)) return { error: "Choose a role." };
  if (role === "student" && !groupId) return { error: "Choose the student's class group." };
  if (!userId && password.length < 8) return { error: "Set an initial password of at least 8 characters." };
  if (password && (password.length < 8 || password.length > 200)) return { error: "Passwords need at least 8 characters." };
  if (userId === admin.id && role !== "admin") return { error: "You can't remove your own administrator role." };

  const values = { name, email, role, identifier, classGroupId: role === "student" ? groupId : null };
  try {
    if (userId) {
      const [existing] = await db.select().from(users).where(eq(users.id, userId));
      if (!existing) return { error: "That account no longer exists." };
      if (existing.role === "lecturer" && role !== "lecturer") {
        const [teaching] = await db
          .select({ id: lectures.id })
          .from(lectures)
          .where(and(eq(lectures.lecturerId, userId), ne(lectures.status, "cancelled")))
          .limit(1);
        if (teaching) return { error: "This lecturer is assigned to lectures. Reassign those before changing the role." };
      }
      await db
        .update(users)
        .set(password ? { ...values, passwordHash: await hashPassword(password) } : values)
        .where(eq(users.id, userId));
      // A new password signs the person out everywhere.
      if (password && userId !== admin.id) await db.delete(sessions).where(eq(sessions.userId, userId));
    } else {
      await db.insert(users).values({ ...values, passwordHash: await hashPassword(password) });
    }
  } catch (e) {
    if (isUnique(e)) return { error: "Another account already uses that email address." };
    throw e;
  }
  refresh();
  if (userId) return { redirect: "/admin/people?saved=1" };
  return { ok: `Account created for ${name}. Share the initial password with them privately.` };
}

export async function setUserActive(_: FormState, data: FormData): Promise<FormState> {
  // OWNER-GUARD: the main administrator can never be deactivated by another administrator.
  {
    const targetId = id(data, "userId");
    if (targetId && String(data.get("active")) === "false") {
      const [target] = await db.select({ isOwner: users.isOwner }).from(users).where(eq(users.id, targetId));
      const me = await requireRole("admin");
      if (target?.isOwner && targetId !== me.id) {
        return { error: "The main administrator can't be deactivated by another administrator." };
      }
    }
  }
  const admin = await requireRole("admin");
  const userId = id(data, "userId");
  const active = str(data, "active") === "true";
  if (!userId) return { error: "That account no longer exists." };
  if (userId === admin.id) return { error: "You can't deactivate your own account." };
  await db.update(users).set({ active }).where(eq(users.id, userId));
  if (!active) await db.delete(sessions).where(eq(sessions.userId, userId));
  refresh();
  return {};
}

/* ───────────────────────── Catalogue ───────────────────────── */

export async function saveCourse(_: FormState, data: FormData): Promise<FormState> {
  await requireRole("admin");
  const rowId = id(data, "id");
  const code = str(data, "code").toUpperCase();
  const title = str(data, "title");
  if (!code || code.length > 20) return { error: "Enter a course code, for example CSC 201." };
  if (!title || title.length > 120) return { error: "Enter the course title." };
  try {
    if (rowId) await db.update(courses).set({ code, title }).where(eq(courses.id, rowId));
    else await db.insert(courses).values({ code, title });
  } catch (e) {
    if (isUnique(e)) return { error: `Course code ${code} already exists.` };
    throw e;
  }
  refresh();
  return { ok: rowId ? "Saved." : `${code} added.` };
}

export async function saveGroup(_: FormState, data: FormData): Promise<FormState> {
  await requireRole("admin");
  const rowId = id(data, "id");
  const name = str(data, "name");
  const programme = str(data, "programme");
  if (!name || name.length > 120) return { error: "Enter a name for the class group." };
  if (name.includes(",")) return { error: "Class group names can't contain commas (they're used in timetable imports)." };
  try {
    if (rowId) await db.update(classGroups).set({ name, programme }).where(eq(classGroups.id, rowId));
    else await db.insert(classGroups).values({ name, programme });
  } catch (e) {
    if (isUnique(e)) return { error: "A class group with that name already exists." };
    throw e;
  }
  refresh();
  return { ok: rowId ? "Saved." : `${name} added.` };
}

export async function saveVenue(_: FormState, data: FormData): Promise<FormState> {
  await requireRole("admin");
  const rowId = id(data, "id");
  const name = str(data, "name");
  const location = str(data, "location");
  const capRaw = str(data, "capacity");
  const capacity = capRaw ? Number(capRaw) : null;
  if (!name || name.length > 80) return { error: "Enter the venue name." };
  if (name.includes(",")) return { error: "Venue names can't contain commas (they're used in timetable imports)." };
  if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1 || capacity > 100000)) {
    return { error: "Capacity must be a whole number." };
  }
  try {
    if (rowId) await db.update(venues).set({ name, location, capacity }).where(eq(venues.id, rowId));
    else await db.insert(venues).values({ name, location, capacity });
  } catch (e) {
    if (isUnique(e)) return { error: "A venue with that name already exists." };
    throw e;
  }
  refresh();
  return { ok: rowId ? "Saved." : `${name} added.` };
}

/* ───────────────────────── Announcements & settings ───────────────────────── */

export async function sendAnnouncement(_: FormState, data: FormData): Promise<FormState> {
  const admin = await requireRole("admin");
  const title = str(data, "title");
  const body = str(data, "body");
  const audience = str(data, "audience");
  if (title.length < 3 || title.length > 120) return { error: "Give the announcement a title (up to 120 characters)." };
  if (body.length < 3 || body.length > 1000) return { error: "Write the message (up to 1,000 characters)." };

  let label = "Everyone";
  let where = inArray(users.role, ["student", "lecturer"]);
  if (audience === "students") {
    label = "All students";
    where = eq(users.role, "student");
  } else if (audience === "lecturers") {
    label = "All lecturers";
    where = eq(users.role, "lecturer");
  } else if (audience.startsWith("group:")) {
    const groupId = Number(audience.slice(6));
    const [group] = Number.isInteger(groupId)
      ? await db.select().from(classGroups).where(eq(classGroups.id, groupId))
      : [];
    if (!group) return { error: "Choose who should receive this." };
    label = group.name;
    where = and(eq(users.role, "student"), eq(users.classGroupId, group.id))!;
  } else if (audience !== "all") {
    return { error: "Choose who should receive this." };
  }

  const recipients = await db.select({ id: users.id }).from(users).where(and(where, eq(users.active, true)));
  if (!recipients.length) return { error: "Nobody matches that audience yet, so nothing was sent." };

  await db.transaction(async (tx) => {
    await tx
      .insert(announcements)
      .values({ authorId: admin.id, audience: label, title, body, recipientCount: recipients.length });
    await notify(
      tx,
      recipients.map((r) => r.id),
      { kind: "announcement", title, body },
    );
  });
  refresh();
  return { ok: `Sent to ${recipients.length} ${recipients.length === 1 ? "person" : "people"}.` };
}

export async function saveSettings(_: FormState, data: FormData): Promise<FormState> {
  await requireRole("admin");
  const institutionName = str(data, "institutionName");
  const departmentName = str(data, "departmentName");
  const timezone = str(data, "timezone");
  const lead = Number(data.get("lead"));
  const followUp = Number(data.get("followUp"));
  const escalate = Number(data.get("escalate"));
  const domain = str(data, "domain").toLowerCase().replace(/^@/, "");

  if (!institutionName || institutionName.length > 100) return { error: "Enter the institution's name." };
  if (departmentName.length > 100) return { error: "Keep the department or programme name under 100 characters." };
  if (!isValidTimeZone(timezone)) return { error: "Choose a valid time zone." };
  if (!Number.isInteger(lead) || lead < 5 || lead > 180) return { error: "The reminder must go out between 5 and 180 minutes before a lecture." };
  if (!Number.isInteger(followUp) || followUp < 1 || followUp > 120) return { error: "The follow-up delay must be between 1 and 120 minutes." };
  if (!Number.isInteger(escalate) || escalate <= followUp || escalate > 240) {
    return { error: "The office must be alerted after the follow-up reminder, not before it." };
  }
  if (domain && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) return { error: "Enter an email domain such as students.example.edu, or leave it empty." };

  await db
    .update(settings)
    .set({
      institutionName,
      departmentName,
      timezone,
      reminderLeadMinutes: lead,
      followUpAfterMinutes: followUp,
      escalateAfterMinutes: escalate,
      studentEmailDomain: domain || null,
    })
    .where(eq(settings.id, 1));
  refresh();
  return { ok: "Settings saved." };
}

export async function runSchedulerNow(_: FormState, _data: FormData): Promise<FormState> {
  await requireRole("admin");
  let engine = "Node.js";
  let result: { reminders: number; followUps: number; escalations: number };
  try {
    const cpp = await runCppSchedulerTick();
    if (cpp) {
      engine = "C++17";
      result = cpp;
    } else {
      result = await runTick();
    }
  } catch (err) {
    console.error("[cpp-engine] tick failed, falling back to Node.js scheduler", err);
    result = await runTick();
  }
  refresh();
  const total = result.reminders + result.followUps + result.escalations;
  if (total === 0) {
    return { ok: `Checked upcoming lectures via ${engine} engine: no reminders, follow-ups or escalations were due.` };
  }
  return {
    ok: `Processed via ${engine} engine: ${result.reminders} reminder${result.reminders === 1 ? "" : "s"}, ${result.followUps} follow-up${result.followUps === 1 ? "" : "s"}, ${result.escalations} escalation${result.escalations === 1 ? "" : "s"}.`,
  };
}
/* ───────────────────── Catalogue: deletion ───────────────────── */

/** Courses, venues and class groups can only be removed when no lecture (or student) still uses them. */
export async function deleteCourse(_: FormState, data: FormData): Promise<FormState> {
  await requireRole("admin");
  const rowId = id(data, "id");
  if (!rowId) return { error: "That course no longer exists." };
  const [used] = await db.select({ id: lectures.id }).from(lectures).where(eq(lectures.courseId, rowId)).limit(1);
  if (used) return { error: "This course still has lectures on the timetable. Cancel or remove those lectures first." };
  await db.delete(courses).where(eq(courses.id, rowId));
  refresh();
  return { ok: "Course deleted." };
}

export async function deleteVenue(_: FormState, data: FormData): Promise<FormState> {
  await requireRole("admin");
  const rowId = id(data, "id");
  if (!rowId) return { error: "That venue no longer exists." };
  const [used] = await db.select({ id: lectures.id }).from(lectures).where(eq(lectures.venueId, rowId)).limit(1);
  if (used) return { error: "This venue still has lectures on the timetable. Move those lectures to another room first." };
  await db.delete(venues).where(eq(venues.id, rowId));
  refresh();
  return { ok: "Venue deleted." };
}

export async function deleteGroup(_: FormState, data: FormData): Promise<FormState> {
  await requireRole("admin");
  const rowId = id(data, "id");
  if (!rowId) return { error: "That class group no longer exists." };
  const [lecture] = await db.select({ id: lectures.id }).from(lectures).where(eq(lectures.classGroupId, rowId)).limit(1);
  if (lecture) return { error: "This class group still has lectures on the timetable. Remove those lectures first." };
  const [student] = await db.select({ id: users.id }).from(users).where(eq(users.classGroupId, rowId)).limit(1);
  if (student) return { error: "Students are still assigned to this class group. Move them to another group first." };
  await db.delete(classGroups).where(eq(classGroups.id, rowId));
  refresh();
  return { ok: "Class group deleted." };
}
