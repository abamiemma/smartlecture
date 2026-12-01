import { headers } from "next/headers";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { classGroups, settings, users } from "@/db/schema";
import {
  createSession,
  destroySession,
  DUMMY_HASH,
  hashPassword,
  rateLimit,
  verifyPassword,
} from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { isValidTimeZone } from "@/lib/time";
import type { FormState } from "@/lib/types";

async function clientKey() {
  return (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

/** First-time setup: configures the institution and creates the first administrator account. */
export async function setupInstitution(_: FormState, data: FormData): Promise<FormState> {
  const institutionName = String(data.get("institutionName") ?? "").trim();
  const departmentName = String(data.get("departmentName") ?? "").trim();
  const timezone = String(data.get("timezone") ?? "UTC").trim();
  const domain = String(data.get("domain") ?? "").trim().toLowerCase().replace(/^@/, "");
  const name = String(data.get("name") ?? "").trim();
  const email = String(data.get("email") ?? "").trim().toLowerCase();
  const identifier = String(data.get("identifier") ?? "").trim() || null;
  const password = String(data.get("password") ?? "");
  const confirm = String(data.get("confirm") ?? "");

  if (institutionName.length < 2 || institutionName.length > 100) {
    return { error: "Enter the name of your institution." };
  }
  if (departmentName.length > 100) {
    return { error: "Keep the department or programme name under 100 characters." };
  }
  if (!isValidTimeZone(timezone)) {
    return { error: "Choose a valid time zone." };
  }
  if (domain && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) {
    return { error: "Enter an email domain such as university.edu, or leave it blank." };
  }
  if (name.length < 2 || name.length > 80) {
    return { error: "Enter the administrator's full name." };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) {
    return { error: "Enter a valid administrator email address." };
  }
  if (password.length < 8 || password.length > 200) {
    return { error: "Choose a password of at least 8 characters." };
  }
  if (password !== confirm) {
    return { error: "The two passwords don't match." };
  }

  const hash = await hashPassword(password);

  const createdId = await db.transaction(async (tx) => {
    const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(users);
    if (count > 0) return null;

    await tx
      .insert(settings)
      .values({
        id: 1,
        institutionName,
        departmentName,
        timezone,
        studentEmailDomain: domain || null,
      })
      .onConflictDoUpdate({
        target: settings.id,
        set: {
          institutionName,
          departmentName,
          timezone,
          studentEmailDomain: domain || null,
        },
      });

    const [admin] = await tx
      .insert(users)
      .values({
        name,
        email,
        identifier,
        role: "admin",
        passwordHash: hash,
      })
      .returning({ id: users.id });
    return admin.id;
  });

  if (!createdId) {
    return { error: "This institution has already been set up. Sign in with your administrator account." };
  }

  await createSession(createdId);
  return { redirect: "/dashboard" };
}

export async function login(_: FormState, data: FormData): Promise<FormState> {
  const email = String(data.get("email") ?? "").trim().toLowerCase();
  const password = String(data.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };
  if (!rateLimit(`login:${await clientKey()}:${email}`, 8, 10 * 60_000)) {
    return { error: "Too many sign-in attempts. Wait a few minutes and try again." };
  }

  const [user] = await db.select().from(users).where(eq(users.email, email));
  const matches = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !matches) return { error: "That email and password don't match an account." };
  if (!user.active) return { error: "This account has been deactivated. Contact the timetable office." };

  await createSession(user.id);
  return { redirect: "/dashboard" };
}

export async function logout(): Promise<FormState> {
  await destroySession();
  return { redirect: "/" };
}

/** Student self-registration. Lecturer and office accounts are created by an administrator. */
export async function register(_: FormState, data: FormData): Promise<FormState> {
  const name = String(data.get("name") ?? "").trim();
  const email = String(data.get("email") ?? "").trim().toLowerCase();
  const identifier = String(data.get("identifier") ?? "").trim();
  const password = String(data.get("password") ?? "");
  const groupId = Number(data.get("classGroupId"));

  if (!rateLimit(`register:${await clientKey()}`, 10, 60 * 60_000)) {
    return { error: "Too many registrations from this connection. Try again later." };
  }
  if (name.length < 2 || name.length > 80) return { error: "Enter your full name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) return { error: "Enter a valid email address." };
  if (!identifier || identifier.length > 40) return { error: "Enter your student ID number." };
  if (password.length < 8 || password.length > 200) return { error: "Choose a password of at least 8 characters." };
  if (password !== String(data.get("confirm") ?? "")) return { error: "The two passwords don't match." };

  const s = await getSettings();
  if (s.studentEmailDomain && !email.endsWith(`@${s.studentEmailDomain}`)) {
    return { error: `Register with your institution email address (ending in @${s.studentEmailDomain}).` };
  }
  const [group] = Number.isInteger(groupId)
    ? await db.select({ id: classGroups.id }).from(classGroups).where(eq(classGroups.id, groupId))
    : [];
  if (!group) return { error: "Choose your class group." };

  const [existing] = await db.select({ id: users.id }).from(users).where(and(eq(users.email, email)));
  if (existing) return { error: "An account with this email already exists. Sign in instead." };

  const [created] = await db
    .insert(users)
    .values({ name, email, identifier, role: "student", classGroupId: group.id, passwordHash: await hashPassword(password) })
    .onConflictDoNothing()
    .returning({ id: users.id });
  if (!created) return { error: "An account with this email already exists. Sign in instead." };

  await createSession(created.id);
  return { redirect: "/dashboard" };
}
