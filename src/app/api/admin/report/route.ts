import { and, asc, gte, lte } from "drizzle-orm";
import { lectures } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { lectureSelect } from "@/lib/lectures";
import { loadSettings } from "@/lib/settings";
import { displayStatus, STATUS_META } from "@/lib/status";
import { dateKey, fmtTime } from "@/lib/time";

export const dynamic = "force-dynamic";

/** Quotes a CSV cell and neutralises values a spreadsheet would run as a formula. */
function cell(value: string | number | null | undefined) {
  let v = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
  return `"${v.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return new Response("Not found", { status: 404 });

  const requested = Number(new URL(request.url).searchParams.get("days"));
  const days = [7, 30, 90].includes(requested) ? requested : 30;
  const tz = (await loadSettings()).timezone;
  const now = new Date();
  const since = new Date(now.getTime() - days * 86400_000);

  const rows = await lectureSelect()
    .where(and(gte(lectures.startsAt, since), lte(lectures.endsAt, now)))
    .orderBy(asc(lectures.startsAt));

  const stamp = (d: Date | null) => (d ? `${dateKey(d, tz)} ${fmtTime(d, tz)}` : "");
  const header = [
    "date", "start", "end", "course_code", "course_title", "lecturer", "class_group", "venue", "outcome",
    "reminder_sent", "lecturer_confirmed", "escalated", "originally_scheduled", "previous_venue", "reason",
  ];
  const lines = rows.map((l) =>
    [
      dateKey(l.startsAt, tz),
      fmtTime(l.startsAt, tz),
      fmtTime(l.endsAt, tz),
      l.courseCode,
      l.courseTitle,
      l.lecturerName,
      l.groupName,
      l.venueName,
      STATUS_META[displayStatus(l, now)].label,
      stamp(l.reminderSentAt),
      stamp(l.lecturerConfirmedAt),
      stamp(l.escalatedAt),
      stamp(l.originalStartsAt),
      l.prevVenueName,
      l.statusReason,
    ]
      .map(cell)
      .join(","),
  );

  return new Response([header.join(","), ...lines].join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="smartlecture-report-${days}d-${dateKey(now, tz)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
