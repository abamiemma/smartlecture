import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { and, desc, eq, gt, inArray, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { passwordResets, sessions, users } from "@/db/schema";
import { createSession, hashPassword, rateLimit, requireRole, requireUser, verifyPassword } from "@/lib/auth";
import { notify } from "@/lib/notify";
import type { FormState } from "@/lib/types";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_HOURS = 24;
const MAX_ATTEMPTS = 5;

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
const cleanCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");

function newCode() {
  let out = "";
  for (let i = 0; i < 8; i++) out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return out;
}

async function clientKey() {
  return (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

function passwordProblem(password: string, confirm: string) {
  if (password.length < 8 || password.length > 200) return "Choose a new password of at least 8 characters.";
  if (password !== confirm) return "The two new passwords don't match.";
  return null;
}

/** Signed-in users change their own password. Every other device is signed out. */
export async function changePassword(_: FormState, data: FormData): Promise<FormState> {
  const user = await requireUser();
  const current = String(data.get("current") ?? "");
  const next = String(data.get("password") ?? "");
  const confirm = String(data.get("confirm") ?? "");

  if (!rateLimit(`pwchange:${user.id}`, 8, 10 * 60_000)) {
    return { error: "Too many attempts. Wait a few minutes and try again." };
  }
  const [row] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, user.id));
  if (!row || !(await verifyPassword(current, row.hash))) return { error: "Your current password is not correct." };
  const problem = passwordProblem(next, confirm);
  if (problem) return { error: problem };
  if (next === current) return { error: "Choose a password that is different from your current one." };

  await db.update(users).set({ passwordHash: await hashPassword(next) }).where(eq(users.id, user.id));
  await db
    .update(passwordResets)
    .set({ status: "used", codeHash: null })
    .where(and(eq(passwordResets.userId, user.id), inArray(passwordResets.status, ["pending", "approved"])));
  await db.delete(sessions).where(eq(sessions.userId, user.id));
  await createSession(user.id);
  return { ok: "Password changed. Your other devices have been signed out." };
}

/** Public: asks the timetable office for a reset. Never reveals whether the email has an account. */
export async function requestPasswordReset(_: FormState, data: FormData): Promise<FormState> {
  const email = String(data.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) {
    return { error: "Enter the email address you sign in with." };
  }
  if (!rateLimit(`pwreset-ip:${await clientKey()}`, 6, 60 * 60_000) || !rateLimit(`pwreset:${email}`, 3, 60 * 60_000)) {
    return { error: "Too many requests. Try again later, or visit the timetable office." };
  }
  const done: FormState = {
    ok: "If that email belongs to an active account, the timetable office has been notified. Once they confirm it is you, they will give you a reset code to enter on the Reset password page.",
  };

  const [user] = await db.select().from(users).where(eq(users.email, email));
  if (!user || !user.active) return done;

  const [open] = await db
    .select({ id: passwordResets.id })
    .from(passwordResets)
    .where(
      and(
        eq(passwordResets.userId, user.id),
        or(
          eq(passwordResets.status, "pending"),
          and(eq(passwordResets.status, "approved"), gt(passwordResets.expiresAt, new Date())),
        ),
      ),
    )
    .limit(1);
  if (open) return done;

  await db.insert(passwordResets).values({ userId: user.id });
  const admins = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, "admin"), eq(users.active, true), ne(users.id, user.id)));
  await notify(
    db,
    admins.map((a) => a.id),
    {
      kind: "update",
      title: `Password reset request: ${user.name}`,
      body: `${user.name} (${user.email}${user.identifier ? `, ${user.identifier}` : ""}) asked to reset their password. Confirm it is really them, then issue a reset code on the People page.`,
    },
  );
  revalidatePath("/", "layout");
  return done;
}

/** Administrator: issue a one-time code for a request, or decline it. */
export async function resolvePasswordReset(_: FormState, data: FormData): Promise<FormState> {
  await requireRole("admin");
  const id = Number(data.get("requestId"));
  if (!Number.isInteger(id) || id <= 0) return { error: "That request no longer exists." };

  const [req] = await db
    .select({ id: passwordResets.id, status: passwordResets.status, name: users.name, active: users.active })
    .from(passwordResets)
    .innerJoin(users, eq(users.id, passwordResets.userId))
    .where(eq(passwordResets.id, id));
  if (!req || !["pending", "approved"].includes(req.status)) {
    return { error: "That request has already been dealt with." };
  }

  if (String(data.get("decision") ?? "") === "decline") {
    await db.update(passwordResets).set({ status: "declined", codeHash: null }).where(eq(passwordResets.id, id));
    revalidatePath("/", "layout");
    return { ok: `Request closed. ${req.name} can no longer use a reset code.` };
  }
  if (!req.active) return { error: "This account is deactivated. Reactivate it before issuing a code." };

  const code = newCode();
  await db
    .update(passwordResets)
    .set({
      status: "approved",
      codeHash: sha256(code),
      attempts: 0,
      expiresAt: new Date(Date.now() + CODE_HOURS * 3600_000),
    })
    .where(eq(passwordResets.id, id));
  revalidatePath("/", "layout");
  return {
    ok: `Reset code for ${req.name}: ${code.slice(0, 4)}-${code.slice(4)}. Give it to them privately. It works once, expires in ${CODE_HOURS} hours, and will not be shown again.`,
  };
}

/** Public: set a new password using the one-time code from the timetable office. */
export async function resetPassword(_: FormState, data: FormData): Promise<FormState> {
  const email = String(data.get("email") ?? "").trim().toLowerCase();
  const code = cleanCode(String(data.get("code") ?? ""));
  const password = String(data.get("password") ?? "");
  const confirm = String(data.get("confirm") ?? "");

  if (!email || code.length !== 8) return { error: "Enter your email and the 8-character reset code." };
  const problem = passwordProblem(password, confirm);
  if (problem) return { error: problem };
  if (!rateLimit(`pwcode-ip:${await clientKey()}`, 10, 15 * 60_000) || !rateLimit(`pwcode:${email}`, 6, 15 * 60_000)) {
    return { error: "Too many attempts. Wait a few minutes and try again." };
  }
  const invalid: FormState = {
    error: "That code is not valid or has expired. Check it, or ask the timetable office for a new one.",
  };

  const [user] = await db.select({ id: users.id, active: users.active }).from(users).where(eq(users.email, email));
  if (!user || !user.active) return invalid;

  const [req] = await db
    .select()
    .from(passwordResets)
    .where(and(eq(passwordResets.userId, user.id), eq(passwordResets.status, "approved")))
    .orderBy(desc(passwordResets.id))
    .limit(1);
  if (!req || !req.codeHash || !req.expiresAt || req.expiresAt <= new Date() || req.attempts >= MAX_ATTEMPTS) {
    return invalid;
  }

  const given = Buffer.from(sha256(code));
  const expected = Buffer.from(req.codeHash);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    await db
      .update(passwordResets)
      .set({ attempts: sql`${passwordResets.attempts} + 1` })
      .where(eq(passwordResets.id, req.id));
    return invalid;
  }

  const passwordHash = await hashPassword(password);
  const changed = await db.transaction(async (tx) => {
    const claimed = await tx
      .update(passwordResets)
      .set({ status: "used", codeHash: null })
      .where(and(eq(passwordResets.id, req.id), eq(passwordResets.status, "approved")))
      .returning({ id: passwordResets.id });
    if (!claimed.length) return false;
    await tx.update(users).set({ passwordHash }).where(eq(users.id, user.id));
    await tx.delete(sessions).where(eq(sessions.userId, user.id));
    return true;
  });
  if (!changed) return invalid;

  await createSession(user.id);
  await notify(db, [user.id], {
    kind: "update",
    title: "Your password was reset",
    body: "Your SmartLecture password was changed with a reset code. If this was not you, tell the timetable office immediately.",
  });
  return { redirect: "/dashboard" };
}