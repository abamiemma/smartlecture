import { cache } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings } from "@/db/schema";
import { isValidTimeZone } from "./time";

export type Settings = typeof settings.$inferSelect;

/** Reads the single settings row, creating it with defaults on first use. */
export async function loadSettings(): Promise<Settings> {
  const [row] = await db.select().from(settings).where(eq(settings.id, 1));
  if (row) return row;
  const envTz = process.env.INSTITUTION_TIMEZONE;
  await db
    .insert(settings)
    .values({ id: 1, timezone: envTz && isValidTimeZone(envTz) ? envTz : "UTC" })
    .onConflictDoNothing();
  const [created] = await db.select().from(settings).where(eq(settings.id, 1));
  return created;
}

/** Per-request memoised version for server components and actions. */
export const getSettings = cache(loadSettings);
