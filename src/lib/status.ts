import type { IconName } from "@/components/icons";

export type LectureStatus = "scheduled" | "awaiting" | "confirmed" | "cancelled" | "rescheduled" | "venue_changed";
/** What we show. "no_response" is derived for past lectures nobody confirmed. */
export type DisplayStatus = LectureStatus | "no_response";

export const STATUS_META: Record<
  DisplayStatus,
  { label: string; icon: IconName; chip: string; meaning: string }
> = {
  scheduled: {
    label: "Scheduled",
    icon: "calendar",
    chip: "bg-idle-soft text-idle",
    meaning: "On the timetable. The lecturer will be asked to confirm shortly before it starts.",
  },
  awaiting: {
    label: "Awaiting confirmation",
    icon: "clock",
    chip: "bg-wait-soft text-wait",
    meaning: "The reminder has been sent, but the lecturer has not yet responded.",
  },
  confirmed: {
    label: "Confirmed",
    icon: "check",
    chip: "bg-ok-soft text-ok",
    meaning: "The lecturer has confirmed availability for the scheduled lecture.",
  },
  cancelled: {
    label: "Cancelled",
    icon: "x",
    chip: "bg-stop-soft text-stop",
    meaning: "The lecture will not take place at the scheduled time.",
  },
  rescheduled: {
    label: "Rescheduled",
    icon: "swap",
    chip: "bg-move-soft text-move",
    meaning: "The lecture has been moved to a new date or time. The updated details are shown.",
  },
  venue_changed: {
    label: "Venue changed",
    icon: "pin",
    chip: "bg-place-soft text-place",
    meaning: "The lecture is still scheduled, but the venue has been updated.",
  },
  no_response: {
    label: "No response",
    icon: "alert",
    chip: "bg-wait-soft text-wait",
    meaning: "The lecture time passed without a confirmation from the lecturer.",
  },
};

export function displayStatus(
  l: { status: LectureStatus; endsAt: Date; lecturerConfirmedAt: Date | null },
  now: Date,
): DisplayStatus {
  if (l.status === "cancelled") return "cancelled";
  if (l.endsAt <= now && !l.lecturerConfirmedAt) return "no_response";
  return l.status;
}

export const EVENT_META: Record<string, { label: string; icon: IconName; tone: string }> = {
  created: { label: "Added to timetable", icon: "plus", tone: "bg-idle-soft text-idle" },
  reminder: { label: "Reminder sent", icon: "bell", tone: "bg-idle-soft text-idle" },
  follow_up: { label: "Follow-up sent", icon: "bell", tone: "bg-wait-soft text-wait" },
  escalated: { label: "Escalated", icon: "alert", tone: "bg-wait-soft text-wait" },
  confirmed: { label: "Confirmed", icon: "check", tone: "bg-ok-soft text-ok" },
  cancelled: { label: "Cancelled", icon: "x", tone: "bg-stop-soft text-stop" },
  rescheduled: { label: "Rescheduled", icon: "swap", tone: "bg-move-soft text-move" },
  venue_changed: { label: "Venue changed", icon: "pin", tone: "bg-place-soft text-place" },
  update: { label: "Details updated", icon: "sliders", tone: "bg-idle-soft text-idle" },
  reinstated: { label: "Reinstated", icon: "check", tone: "bg-ok-soft text-ok" },
  proposal_declined: { label: "New time declined", icon: "x", tone: "bg-idle-soft text-idle" },
};

export const NOTICE_ICON: Record<string, IconName> = {
  reminder: "bell",
  confirm_request: "clock",
  confirmed: "check",
  cancelled: "x",
  rescheduled: "swap",
  venue_changed: "pin",
  escalation: "alert",
  proposal: "swap",
  announcement: "megaphone",
  update: "sliders",
};
