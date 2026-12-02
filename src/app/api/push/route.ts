import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { pushSubscriptions } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { pushPublicKey, sendPush } from "@/lib/push";

export const dynamic = "force-dynamic";

type SubscriptionBody = {
  test?: boolean;
  endpoint?: string;
  keys?: { p256dh?: string; auth?: string };
};

const noStore = { headers: { "Cache-Control": "no-store" } };

async function countDevices(userId: number) {
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));
  return n;
}

export async function GET() {
  const user = await getCurrentUser();
  const deviceCount = user ? await countDevices(user.id) : 0;
  return Response.json({ signedIn: !!user, publicKey: pushPublicKey(), deviceCount }, noStore);
}

async function guard(request: Request) {
  if (request.headers.get("x-requested-with") !== "SmartLecture") {
    return { error: Response.json({ error: "Invalid request." }, { status: 403 }) };
  }
  const user = await getCurrentUser();
  if (!user) return { error: Response.json({ error: "Please sign in." }, { status: 401 }) };
  let body: SubscriptionBody = {};
  try {
    body = (await request.json()) as SubscriptionBody;
  } catch {
    body = {};
  }
  return { user, body };
}

export async function POST(request: Request) {
  const g = await guard(request);
  if ("error" in g) return g.error;
  const { user, body } = g;

  if (body.test) {
    const sent = await sendPush([user.id], {
      title: "SmartLecture alerts are on",
      body: "You'll get lecture reminders and changes here, even when the app is closed.",
      url: "/notifications",
    });
    return Response.json({ ok: true, sent, deviceCount: await countDevices(user.id) }, noStore);
  }

  const endpoint = body.endpoint;
  const p256dh = body.keys?.p256dh;
  const auth = body.keys?.auth;
  if (!endpoint || !endpoint.startsWith("https://") || !p256dh || !auth) {
    return Response.json({ error: "Invalid subscription." }, { status: 400 });
  }

  await db
    .insert(pushSubscriptions)
    .values({ userId: user.id, endpoint, p256dh, auth })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId: user.id, p256dh, auth } });
  return Response.json({ ok: true, deviceCount: await countDevices(user.id) }, noStore);
}

export async function DELETE(request: Request) {
  const g = await guard(request);
  if ("error" in g) return g.error;
  if (g.body.endpoint) {
    await db
      .delete(pushSubscriptions)
      .where(and(eq(pushSubscriptions.endpoint, g.body.endpoint), eq(pushSubscriptions.userId, g.user.id)));
  }
  return Response.json({ ok: true, deviceCount: await countDevices(g.user.id) }, noStore);
}