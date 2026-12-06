import { and, eq, gt, lt, ne, or, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { classGroups, courses, lectures, users, venues } from "@/db/schema";
import type { Exec } from "./notify";
import { fmtDayShort, fmtTime } from "./time";
import type { SessionUser } from "./types";

const prevVenue = alias(venues, "prev_venue");

/** Base query for a lecture with everything needed to display it. Add .where()/.orderBy() at the call site. */
export function lectureSelect(ex: Exec = db) {
  return ex
    .select({
      id: lectures.id,
      courseId: lectures.courseId,
      lecturerId: lectures.lecturerId,
      classGroupId: lectures.classGroupId,
      venueId: lectures.venueId,
      startsAt: lectures.startsAt,
      endsAt: lectures.endsAt,
      status: lectures.status,
      statusReason: lectures.statusReason,
      onlineUrl: lectures.onlineUrl,
      lecturerConfirmedAt: lectures.lecturerConfirmedAt,
      reminderSentAt: lectures.reminderSentAt,
      followUpSentAt: lectures.followUpSentAt,
      escalatedAt: lectures.escalatedAt,
      originalStartsAt: lectures.originalStartsAt,
      proposedStartsAt: lectures.proposedStartsAt,
      proposalStatus: lectures.proposalStatus,
      courseCode: courses.code,
      courseTitle: courses.title,
      lecturerName: users.name,
      venueName: venues.name,
      venueLocation: venues.location,
      groupName: classGroups.name,
      prevVenueName: prevVenue.name,
    })
    .from(lectures)
    .innerJoin(courses, eq(courses.id, lectures.courseId))
    .innerJoin(users, eq(users.id, lectures.lecturerId))
    .innerJoin(venues, eq(venues.id, lectures.venueId))
    .innerJoin(classGroups, eq(classGroups.id, lectures.classGroupId))
    .leftJoin(prevVenue, eq(prevVenue.id, lectures.previousVenueId));
}

export type LectureView = Awaited<ReturnType<typeof lectureSelect>>[number];

export async function getLecture(id: number, ex: Exec = db): Promise<LectureView | undefined> {
  const rows = await lectureSelect(ex).where(eq(lectures.id, id));
  return rows[0];
}

/** The slice of the timetable a user is allowed to see. Admins see everything. */
export function scopeFor(user: SessionUser): SQL | undefined {
  if (user.role === "student") return eq(lectures.classGroupId, user.classGroupId ?? -1);
  if (user.role === "lecturer") return eq(lectures.lecturerId, user.id);
  return undefined;
}

export function canView(user: SessionUser, l: LectureView) {
  if (user.role === "admin") return true;
  if (user.role === "lecturer") return l.lecturerId === user.id;
  return user.classGroupId !== null && l.classGroupId === user.classGroupId;
}

export type Slot = {
  courseId: number;
  lecturerId: number;
  classGroupId: number;
  venueId: number;
  startsAt: Date;
  endsAt: Date;
  onlineUrl?: string | null;
};

/** Active lectures that overlap the slot and share its venue, lecturer or class group. */
export async function findConflicts(ex: Exec, slot: Slot, excludeId?: number) {
  return lectureSelect(ex).where(
    and(
      ne(lectures.status, "cancelled"),
      lt(lectures.startsAt, slot.endsAt),
      gt(lectures.endsAt, slot.startsAt),
      excludeId ? ne(lectures.id, excludeId) : undefined,
      or(
        eq(lectures.venueId, slot.venueId),
        eq(lectures.lecturerId, slot.lecturerId),
        eq(lectures.classGroupId, slot.classGroupId),
      ),
    ),
  );
}

export function conflictMessage(conflicts: LectureView[], slot: Slot, tz: string) {
  return conflicts
    .slice(0, 3)
    .map((c) => {
      const why = [
        c.venueId === slot.venueId && `${c.venueName} is already booked`,
        c.lecturerId === slot.lecturerId && `${c.lecturerName} is already teaching`,
        c.classGroupId === slot.classGroupId && `${c.groupName} already has a lecture`,
      ].filter(Boolean);
      return `${why.join(" and ")} (${c.courseCode}, ${fmtDayShort(c.startsAt, tz)} ${fmtTime(c.startsAt, tz)}Ã¢â‚¬â€œ${fmtTime(c.endsAt, tz)})`;
    })
    .join("; ");
}

export function groupByDay<T extends { startsAt: Date }>(rows: T[], key: (d: Date) => string) {
  const out: { key: string; items: T[] }[] = [];
  for (const row of rows) {
    const k = key(row.startsAt);
    const last = out[out.length - 1];
    if (last && last.key === k) last.items.push(row);
    else out.push({ key: k, items: [row] });
  }
  return out;
}
