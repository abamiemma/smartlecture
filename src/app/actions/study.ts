import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { classGroups, studyGroupMembers, studyGroups, studyMessages } from "@/db/schema";
import { rateLimit, requireUser } from "@/lib/auth";
import type { FormState } from "@/lib/types";

const str = (data: FormData, key: string) => String(data.get(key) ?? "").trim();
const num = (data: FormData, key: string) => {
  const n = Number(data.get(key));
  return Number.isInteger(n) && n > 0 ? n : null;
};
const refresh = () => revalidatePath("/", "layout");

async function clientKey() {
  return (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

async function getGroup(groupId: number | null) {
  if (!groupId) return null;
  const [g] = await db.select().from(studyGroups).where(eq(studyGroups.id, groupId));
  return g ?? null;
}

async function isMember(groupId: number, userId: number) {
  const [m] = await db
    .select({ id: studyGroupMembers.id })
    .from(studyGroupMembers)
    .where(and(eq(studyGroupMembers.groupId, groupId), eq(studyGroupMembers.userId, userId)))
    .limit(1);
  return !!m;
}

/** Any signed-in user can start a study group for discussion. */
export async function createStudyGroup(_: FormState, data: FormData): Promise<FormState> {
  const user = await requireUser();
  const name = str(data, "name");
  const description = str(data, "description");
  const classGroupId = num(data, "classGroupId");
  if (name.length < 3 || name.length > 60) return { error: "Give the study group a name between 3 and 60 characters." };
  if (description.length > 500) return { error: "Keep the description under 500 characters." };
  if (classGroupId) {
    const [g] = await db.select({ id: classGroups.id }).from(classGroups).where(eq(classGroups.id, classGroupId));
    if (!g) return { error: "That class group no longer exists." };
  }
  const [row] = await db
    .insert(studyGroups)
    .values({ name, description: description || null, classGroupId, createdBy: user.id })
    .returning({ id: studyGroups.id });
  await db.insert(studyGroupMembers).values({ groupId: row.id, userId: user.id }).onConflictDoNothing();
  refresh();
  return { redirect: `/groups/${row.id}` };
}

export async function joinStudyGroup(_: FormState, data: FormData): Promise<FormState> {
  const user = await requireUser();
  const group = await getGroup(num(data, "groupId"));
  if (!group) return { error: "That study group no longer exists." };
  await db.insert(studyGroupMembers).values({ groupId: group.id, userId: user.id }).onConflictDoNothing();
  refresh();
  return { redirect: `/groups/${group.id}` };
}

export async function leaveStudyGroup(_: FormState, data: FormData): Promise<FormState> {
  const user = await requireUser();
  const group = await getGroup(num(data, "groupId"));
  if (!group) return { error: "That study group no longer exists." };
  await db
    .delete(studyGroupMembers)
    .where(and(eq(studyGroupMembers.groupId, group.id), eq(studyGroupMembers.userId, user.id)));
  refresh();
  return { redirect: "/groups" };
}

/** Members discuss here. Lecturers and office staff can read every group for oversight. */
export async function postStudyMessage(_: FormState, data: FormData): Promise<FormState> {
  const user = await requireUser();
  const group = await getGroup(num(data, "groupId"));
  if (!group) return { error: "That study group no longer exists." };
  if (!rateLimit(`study:${user.id}`, 30, 60_000)) {
    return { error: "You're posting too fast. Wait a minute and try again." };
  }
  const member = await isMember(group.id, user.id);
  if (!member && user.role === "student") return { error: "Join this study group before posting." };
  const body = str(data, "body");
  if (body.length < 1 || body.length > 2000) return { error: "Write a message between 1 and 2000 characters." };
  await db.insert(studyMessages).values({ groupId: group.id, userId: user.id, body });
  refresh();
  return { ok: "Message posted." };
}

export async function deleteStudyGroup(_: FormState, data: FormData): Promise<FormState> {
  const user = await requireUser();
  const group = await getGroup(num(data, "groupId"));
  if (!group) return { error: "That study group no longer exists." };
  if (group.createdBy !== user.id && user.role !== "admin") {
    return { error: "Only the student who started this group, or the timetable office, can delete it." };
  }
  await db.delete(studyGroups).where(eq(studyGroups.id, group.id));
  refresh();
  return { redirect: "/groups" };
}