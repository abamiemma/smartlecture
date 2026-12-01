import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { and, eq, gt, lt } from "drizzle-orm";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import type { Role, SessionUser } from "./types";

const COOKIE = "sl_session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 14;

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [alg, saltHex, keyHex] = stored.split("$");
  if (alg !== "scrypt" || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, "hex");
  const key = await derive(password, Buffer.from(saltHex, "hex"));
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/** Well-formed hash that matches nothing, so unknown emails cost the same time as wrong passwords. */
export const DUMMY_HASH = `scrypt$${"00".repeat(16)}$${"00".repeat(64)}`;

/**
 * Behind HTTPS the cookie is Secure + SameSite=None + Partitioned so the app also
 * works when embedded in a preview frame. State changes require a custom header on
 * /api/actions/*, which cross-site form posts and un-preflighted requests cannot send.
 * Set SESSION_COOKIE_SAMESITE=lax to tighten this when the app is never embedded.
 */
async function cookieOptions() {
  const h = await headers();
  const proto = (h.get("x-forwarded-proto") ?? "").split(",")[0].trim().toLowerCase();
  const origin = (h.get("origin") ?? "").toLowerCase();
  const referer = (h.get("referer") ?? "").toLowerCase();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").toLowerCase();
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  const explicitHttp = proto === "http" || origin.startsWith("http://") || referer.startsWith("http://");
  const https =
    proto === "https" ||
    origin.startsWith("https://") ||
    referer.startsWith("https://") ||
    (!isLocal && !explicitHttp);
  const relaxed = https && process.env.SESSION_COOKIE_SAMESITE !== "lax";
  return {
    httpOnly: true,
    path: "/",
    secure: https,
    sameSite: relaxed ? ("none" as const) : ("lax" as const),
    partitioned: relaxed,
  };
}

export async function createSession(userId: number) {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date(now)));
  await db
    .insert(sessions)
    .values({ tokenHash: sha256(token), userId, expiresAt: new Date(now + MAX_AGE_SECONDS * 1000) });
  (await cookies()).set(COOKIE, token, { ...(await cookieOptions()), maxAge: MAX_AGE_SECONDS });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
  jar.set(COOKIE, "", { ...(await cookieOptions()), maxAge: 0 });
}

export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [row] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      classGroupId: users.classGroupId,
      identifier: users.identifier,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, new Date()), eq(users.active, true)));
  return row ?? null;
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  return user;
}

/** Every page and every action behind a role calls this itself; nothing relies on hidden links. */
export async function requireRole(...roles: Role[]): Promise<SessionUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) redirect("/dashboard");
  return user;
}

const attempts = new Map<string, { count: number; resetAt: number }>();

/** Small in-memory limiter for sign-in and registration. Returns false once the limit is hit. */
export function rateLimit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + windowMs });
    if (attempts.size > 5000) for (const [k, v] of attempts) if (v.resetAt < now) attempts.delete(k);
    return true;
  }
  entry.count += 1;
  return entry.count <= max;
}
