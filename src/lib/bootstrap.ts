import fs from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db } from "@/db";
import { startScheduler } from "./scheduler";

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

async function ensureLaterTables() {
  await db.execute(sql`
    create table if not exists push_subscriptions (
      id serial primary key,
      user_id integer not null constraint push_subscriptions_user_id_users_id_fk references users(id) on delete cascade,
      endpoint text not null constraint push_subscriptions_endpoint_unique unique,
      p256dh text not null,
      auth text not null,
      created_at timestamp with time zone not null default now()
    )
  `);
  await db.execute(sql`
    create table if not exists password_resets (
      id serial primary key,
      user_id integer not null constraint password_resets_user_id_users_id_fk references users(id) on delete cascade,
      status text not null default 'pending',
      code_hash text,
      attempts integer not null default 0,
      expires_at timestamp with time zone,
      created_at timestamp with time zone not null default now()
    )
  `);
}

export async function bootstrap() {
  try {
    await ensureSchema();
    await ensureLaterTables();
  } catch (err) {
    console.error("[bootstrap] start-up tasks failed", err);
  }
  startScheduler();
}