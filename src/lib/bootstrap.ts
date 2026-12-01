import fs from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db } from "@/db";
import { startScheduler } from "./scheduler";

/** On a brand-new database, create the tables from the checked-in migrations. */
async function ensureSchema() {
  const res = await db.execute(sql`select to_regclass('public.users') as present`);
  if (res.rows[0]?.present) return;
  const folder = path.join(process.cwd(), "drizzle");
  if (!fs.existsSync(folder)) {
    console.error("[bootstrap] tables are missing and no ./drizzle migrations folder was found. Run `npx drizzle-kit push`.");
    return;
  }
  await migrate(db, { migrationsFolder: folder });
  console.log("[bootstrap] database schema created");
}

/** Runs once when the server process starts (see src/instrumentation.ts). */
export async function bootstrap() {
  try {
    await ensureSchema();
  } catch (err) {
    console.error("[bootstrap] start-up tasks failed", err);
  }
  startScheduler();
}
