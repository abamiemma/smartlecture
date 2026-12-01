import Link from "next/link";
import type { ReactNode } from "react";
import type { LectureView } from "@/lib/lectures";
import { displayStatus, STATUS_META, type DisplayStatus } from "@/lib/status";
import { dateKey, dayLabel, fmtDayShort, fmtStamp, fmtTime, keyLabel, untilLabel } from "@/lib/time";
import type { Role } from "@/lib/types";
import { Icon } from "./icons";

export function StatusChip({ status, size = "md" }: { status: DisplayStatus; size?: "md" | "lg" }) {
  const m = STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-semibold whitespace-nowrap ${m.chip} ${
        size === "lg" ? "px-3.5 py-1.5 text-sm" : "px-2.5 py-1 text-xs"
      }`}
    >
      <Icon name={m.icon} className={size === "lg" ? "size-4" : "size-3.5"} />
      {m.label}
    </span>
  );
}

/** One plain-language sentence explaining where a lecture stands right now. */
export function statusLine(l: LectureView, tz: string, now: Date, lead: number): string {
  const st = displayStatus(l, now);
  const moved = l.originalStartsAt
    ? ` Moved from ${fmtDayShort(l.originalStartsAt, tz)} at ${fmtTime(l.originalStartsAt, tz)}.`
    : "";
  const room = l.prevVenueName ? ` The venue changed from ${l.prevVenueName} to ${l.venueName}.` : "";
  const willAsk = `${l.lecturerName} will be asked to confirm ${lead} minutes before the start.`;
  switch (st) {
    case "cancelled":
      return (
        `This lecture will not take place.${l.statusReason ? ` Reason: ${l.statusReason}` : ""}` +
        (l.proposalStatus === "pending" && l.proposedStartsAt
          ? ` A new time (${fmtDayShort(l.proposedStartsAt, tz)} at ${fmtTime(l.proposedStartsAt, tz)}) has been suggested and is awaiting approval.`
          : "")
      );
    case "awaiting":
      return (
        `Reminder sent at ${fmtTime(l.reminderSentAt ?? now, tz)}. ${l.lecturerName} hasn't responded yet` +
        `${l.escalatedAt ? ", and the timetable office has been alerted" : ""}. The lecture has not been cancelled.${room}${moved}`
      );
    case "confirmed":
      return `${l.lecturerName} confirmed ${l.lecturerConfirmedAt ? fmtStamp(l.lecturerConfirmedAt, tz, now) : ""}.${room}${moved}`;
    case "rescheduled":
      return `${moved.trim()} ${willAsk}${room}`.trim();
    case "venue_changed":
      return `Now in ${l.venueName}${l.prevVenueName ? `, not ${l.prevVenueName}` : ""}. ${
        l.lecturerConfirmedAt ? `${l.lecturerName} has confirmed.` : willAsk
      }${moved}`;
    case "no_response":
      return "The lecture time passed without a confirmation from the lecturer.";
    default:
      return willAsk;
  }
}

export function LectureRow({
  l,
  tz,
  now,
  audience,
}: {
  l: LectureView;
  tz: string;
  now: Date;
  audience: Role;
}) {
  const st = displayStatus(l, now);
  const cancelled = st === "cancelled";
  const until = cancelled ? null : untilLabel(l.startsAt, l.endsAt, now);
  const who =
    audience === "student" ? l.lecturerName : audience === "lecturer" ? l.groupName : `${l.lecturerName} · ${l.groupName}`;

  return (
    <li>
      <Link
        href={`/lectures/${l.id}`}
        className="grid grid-cols-[4.25rem_1fr] gap-x-4 px-4 py-4 transition-colors hover:bg-white sm:grid-cols-[5.25rem_1fr_auto] sm:items-center sm:px-5"
      >
        <div className={`font-mono tabular-nums ${cancelled ? "text-muted line-through" : ""}`}>
          <div className="text-xl leading-none font-semibold sm:text-2xl">{fmtTime(l.startsAt, tz)}</div>
          <div className="mt-1.5 text-xs text-muted">to {fmtTime(l.endsAt, tz)}</div>
        </div>
        <div className="min-w-0">
          <p className="leading-snug">
            <span className="font-display font-semibold">{l.courseCode}</span>{" "}
            <span className="text-muted">{l.courseTitle}</span>
          </p>
          <p className="mt-1 text-sm text-muted">
            {l.venueName} · {who}
          </p>
          {!cancelled && l.prevVenueName && (
            <p className="mt-1.5 flex items-center gap-1.5 text-[13px] font-medium text-place">
              <Icon name="pin" className="size-3.5" />
              Venue changed, was {l.prevVenueName}
            </p>
          )}
          {!cancelled && l.originalStartsAt && (
            <p className="mt-1.5 flex items-center gap-1.5 text-[13px] font-medium text-move">
              <Icon name="swap" className="size-3.5" />
              Moved from {fmtDayShort(l.originalStartsAt, tz)} {fmtTime(l.originalStartsAt, tz)}
            </p>
          )}
          {cancelled && l.statusReason && <p className="mt-1.5 text-[13px] text-stop">{l.statusReason}</p>}
          {cancelled && l.proposalStatus === "pending" && (
            <p className="mt-1 text-[13px] font-medium text-move">New time suggested, awaiting approval</p>
          )}
          {(st === "venue_changed" || st === "rescheduled") && l.lecturerConfirmedAt && (
            <p className="mt-1.5 flex items-center gap-1.5 text-[13px] font-medium text-ok">
              <Icon name="check" className="size-3.5" />
              Lecturer confirmed
            </p>
          )}
        </div>
        <div className="col-start-2 mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 sm:col-start-3 sm:mt-0 sm:flex-col sm:items-end">
          <StatusChip status={st} />
          {until && <span className="text-xs font-medium text-muted">{until}</span>}
        </div>
      </Link>
    </li>
  );
}

export function LectureList(props: { items: LectureView[]; tz: string; now: Date; audience: Role }) {
  return (
    <ul className="card divide-y divide-line overflow-hidden">
      {props.items.map((l) => (
        <LectureRow key={l.id} l={l} tz={props.tz} now={props.now} audience={props.audience} />
      ))}
    </ul>
  );
}

/** Lectures grouped under day headings ("Today · Tue 13 May"). */
export function DaySections({
  rows,
  tz,
  now,
  audience,
}: {
  rows: LectureView[];
  tz: string;
  now: Date;
  audience: Role;
}) {
  const groups: { key: string; items: LectureView[] }[] = [];
  for (const row of rows) {
    const key = dateKey(row.startsAt, tz);
    const last = groups[groups.length - 1];
    if (last?.key === key) last.items.push(row);
    else groups.push({ key, items: [row] });
  }
  return (
    <div className="grid gap-6">
      {groups.map((g) => {
        const rel = dayLabel(g.items[0].startsAt, tz, now);
        const full = keyLabel(g.key);
        return (
          <section key={g.key}>
            <h3 className="eyebrow mb-2.5">{rel === full ? full : `${rel} · ${full}`}</h3>
            <LectureList items={g.items} tz={tz} now={now} audience={audience} />
          </section>
        );
      })}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  sub,
  children,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 className="font-display text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{title}</h1>
        {sub && <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </header>
  );
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="font-display text-xl font-semibold tracking-tight">{children}</h2>
      {aside && <div className="text-sm text-muted">{aside}</div>}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-6 py-10 text-center">
      <p className="font-display text-lg font-semibold">{title}</p>
      {children && <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-muted">{children}</p>}
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
  className = "",
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="hint block">{hint}</span>}
    </label>
  );
}
