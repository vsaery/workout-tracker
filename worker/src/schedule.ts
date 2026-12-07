/** When reminders are due, in the user's own time zone. Pure functions, unit tested. */

export interface Schedule {
  /** Gym days, 0 = Sunday … 6 = Saturday. */
  days: number[];
  /** Planned gym time, "HH:MM" (24 h, local). */
  gymTime: string;
  /** Send the "plan tomorrow" reminder on nights before gym days. */
  plan: boolean;
  /** Time of the plan reminder, "HH:MM" (default 23:00). */
  planTime: string;
  /** IANA time zone of the phone, e.g. "Asia/Kolkata". */
  tz: string;
}

/** Gym reminders: 30 and 15 minutes before, and at the planned time. */
export type SlotKind = 'gym-30' | 'gym-15' | 'gym-0' | 'plan';

export interface Slot {
  kind: SlotKind;
  /** Local date (YYYY-MM-DD) of the gym day it is about. */
  gymDate: string;
  /** Unique per reminder, for not sending twice: "2026-12-07:gym-30". */
  id: string;
  /** Minutes until the gym time (gym slots). */
  minutesBefore: number;
  /** Minutes since the reminder's time (0 = right on time). */
  lateBy: number;
}

const GYM_OFFSETS: [SlotKind, number][] = [
  ['gym-30', 30],
  ['gym-15', 15],
  ['gym-0', 0],
];

export const isTime = (s: unknown): s is string => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

export function isTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Local calendar date, weekday and minute of day of `now` in `tz`. */
export function localParts(now: Date, tz: string): { date: string; weekday: number; minute: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  return { date: `${parts.year}-${parts.month}-${parts.day}`, weekday, minute: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** Adds days to a YYYY-MM-DD date. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * How long after its time a reminder may still go out. The cron runs every 5 minutes, but Cloudflare
 * sometimes runs it late or skips a run; sent ids stop repeats. Under 15 so a late 30-minute reminder
 * can't arrive after the 15-minute one. Older ones are logged as missed (see LOOKBACK_MIN).
 */
export const CATCH_UP_MIN = 12;
/** How far back the cron looks for reminders it never handled, to log them as missed. */
export const LOOKBACK_MIN = 90;

/** Reminders due now: those whose time falls in (now − windowMin, now]. */
export function dueSlots(now: Date, s: Schedule, windowMin = CATCH_UP_MIN): Slot[] {
  const { date: today, weekday, minute } = localParts(now, s.tz);
  const out: Slot[] = [];
  const due = (t: number) => minute - t >= 0 && minute - t < windowMin;

  // Gym reminders for today's gym time, and for tomorrow's when it's just after midnight
  // (e.g. a 00:15 gym time sends its 30-minute reminder at 23:45 the day before).
  const gym = toMinutes(s.gymTime);
  for (const [dayOffset, day] of [
    [0, weekday],
    [1, (weekday + 1) % 7],
  ] as const) {
    if (!s.days.includes(day)) continue;
    const gymDate = addDays(today, dayOffset);
    for (const [kind, before] of GYM_OFFSETS) {
      const t = gym + dayOffset * 1440 - before;
      if (due(t)) out.push({ kind, gymDate, id: `${gymDate}:${kind}`, minutesBefore: before, lateBy: minute - t });
    }
  }

  // "Plan tomorrow" on nights before a gym day.
  if (s.plan && s.days.includes((weekday + 1) % 7) && due(toMinutes(s.planTime))) {
    const gymDate = addDays(today, 1);
    out.push({ kind: 'plan', gymDate, id: `${gymDate}:plan`, minutesBefore: 0, lateBy: minute - toMinutes(s.planTime) });
  }
  return out;
}
