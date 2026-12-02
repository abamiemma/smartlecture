import { and, eq, inArray } from "drizzle-orm";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { lectureEvents, notifications, users } from "@/db/schema";
import { sendPush } from "./push";

/** Either the shared client or an open transaction, so workflows can run atomically. */
export type Exec = PgDatabase<NodePgQueryResultHKT, Record<string, never>>;

export type Notice = { lectureId?: number | null; kind: string; title: string; body: string; at?: Date };

/** Writes one inbox row per recipient. Returns how many people were notified. */
export async function notify(ex: Exec, userIds: number[], n: Notice) {
  const ids = [...new Set(userIds)];
  if (!ids.length) return 0;
  await ex.insert(notifications).values(
    ids.map((userId) => ({
      userId,
      lectureId: n.lectureId ?? null,
      kind: n.kind,
      title: n.title,
      body: n.body,
      createdAt: n.at ?? new Date(),
    })),
  );
  void sendPush(ids, {
    title: n.title,
    body: n.body,
    url: n.lectureId ? `/lectures/${n.lectureId}` : "/notifications",
  }).catch((err) => console.error("[push] failed", err));
  return ids.length;
}

export async function logEvent(
  ex: Exec,
  lectureId: number,
  actorId: number | null,
  type: string,
  summary: string,
  at: Date = new Date(),
) {
  await ex.insert(lectureEvents).values({ lectureId, actorId, type, summary, createdAt: at });
}

export async function studentIds(ex: Exec, groupIds: number[]) {
  if (!groupIds.length) return [];
  const rows = await ex
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, "student"), eq(users.active, true), inArray(users.classGroupId, groupIds)));
  return rows.map((r) => r.id);
}

export async function adminIds(ex: Exec) {
  const rows = await ex
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, "admin"), eq(users.active, true)));
  return rows.map((r) => r.id);
}