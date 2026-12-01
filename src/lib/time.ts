/**
 * All lecture times are stored as absolute instants and shown in the
 * institution's configured time zone, never the server's or the browser's.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const LONG_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const formatters = new Map<string, Intl.DateTimeFormat>();
const pad = (n: number) => String(n).padStart(2, "0");

export function isValidTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function tzParts(d: Date, tz: string) {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(tz, f);
  }
  const p: Record<string, string> = {};
  for (const part of f.formatToParts(d)) p[part.type] = part.value;
  return { y: +p.year, m: +p.month, d: +p.day, hh: +p.hour, mm: +p.minute, ss: +p.second };
}

/** "2025-05-12" for the given instant in the given zone. */
export function dateKey(d: Date, tz: string) {
  const p = tzParts(d, tz);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

/** "09:05" (24-hour) for the given instant in the given zone. */
export function fmtTime(d: Date, tz: string) {
  const p = tzParts(d, tz);
  return `${pad(p.hh)}:${pad(p.mm)}`;
}

/** Wall-clock date + time in a zone → absolute instant. Returns null for malformed or impossible input. */
export function zonedToUtc(date: string, time: string, tz: string): Date | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  const tm = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!dm || !tm) return null;
  const hh = +tm[1];
  const mi = +tm[2];
  if (hh > 23 || mi > 59) return null;
  const local = Date.UTC(+dm[1], +dm[2] - 1, +dm[3], hh, mi);
  const offset = (ms: number) => {
    const p = tzParts(new Date(ms), tz);
    return Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm, p.ss) - Math.floor(ms / 1000) * 1000;
  };
  let utc = local - offset(local);
  utc = local - offset(utc);
  const out = new Date(utc);
  // Rejects dates like 31 February, which Date.UTC would silently roll over.
  return dateKey(out, tz) === `${dm[1]}-${dm[2]}-${dm[3]}` ? out : null;
}

function keyToUtcDate(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function addDays(key: string, n: number) {
  const t = keyToUtcDate(key);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/** First instant of a calendar day in the zone (falls back an hour if midnight is skipped by a DST change). */
export function startOfDay(key: string, tz: string): Date {
  return zonedToUtc(key, "00:00", tz) ?? zonedToUtc(key, "01:00", tz) ?? keyToUtcDate(key);
}

/** Monday of the week containing the given date key. */
export function weekStart(key: string) {
  const dow = keyToUtcDate(key).getUTCDay();
  return addDays(key, -((dow + 6) % 7));
}

export function isDateKey(v: string | undefined): v is string {
  return !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(keyToUtcDate(v).getTime());
}

/** "Mon 12 May" */
export function keyLabel(key: string, long = false) {
  const t = keyToUtcDate(key);
  const day = (long ? LONG_DAYS : DAYS)[t.getUTCDay()];
  return `${day} ${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}`;
}

export const fmtDayShort = (d: Date, tz: string) => keyLabel(dateKey(d, tz));
export const fmtDayLong = (d: Date, tz: string) => keyLabel(dateKey(d, tz), true);

/** "Today", "Tomorrow", "Yesterday" or "Mon 12 May". */
export function dayLabel(d: Date, tz: string, now: Date) {
  const key = dateKey(d, tz);
  const today = dateKey(now, tz);
  if (key === today) return "Today";
  if (key === addDays(today, 1)) return "Tomorrow";
  if (key === addDays(today, -1)) return "Yesterday";
  return keyLabel(key);
}

/** "today at 09:41" or "Mon 12 May at 09:41": reads naturally mid-sentence. */
export function fmtStamp(d: Date, tz: string, now: Date) {
  const day = dayLabel(d, tz, now);
  const rel = day === "Today" || day === "Tomorrow" || day === "Yesterday" ? day.toLowerCase() : day;
  return `${rel} at ${fmtTime(d, tz)}`;
}

export const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Short countdown for lectures in the next 24 hours; null otherwise. */
export function untilLabel(start: Date, end: Date, now: Date) {
  if (now >= end) return null;
  if (now >= start) return "In progress";
  const mins = Math.ceil((start.getTime() - now.getTime()) / 60000);
  if (mins < 60) return `Starts in ${mins} min`;
  if (mins < 24 * 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `Starts in ${h} h${m ? ` ${m} min` : ""}`;
  }
  return null;
}
