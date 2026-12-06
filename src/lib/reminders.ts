/** Reminder settings and the workout facts shared with the reminder service. Pure, unit tested. */
import type { Session, Template } from '../types';
import { bodyProgress, nextRoutine, weekStats } from './insights';

/** What the user sets in Settings. */
export interface ReminderSettings {
  /** Gym days, 0 = Sunday … 6 = Saturday. */
  days: number[];
  /** "HH:MM", 24 h. */
  gymTime: string;
  /** "Plan tomorrow" at 23:00 on nights before gym days. */
  plan: boolean;
  /** Share last workout date, week streak and next routine to make messages personal. */
  personalise: boolean;
}

/** Stored in `meta` under `reminders`. */
export interface ReminderState extends ReminderSettings {
  enabled: boolean;
  /** Registration on the reminder service. */
  id?: string;
  secret?: string;
  /** Push endpoint last sent to the service. */
  endpoint?: string;
  /** Fingerprint of the last context sent, so unchanged facts aren't re-sent. */
  contextKey?: string;
  contextSentAt?: number;
}

export const REMINDERS_KEY = 'reminders';
export const PLAN_TIME = '23:00';

export const DEFAULT_REMINDERS: ReminderState = { enabled: false, days: [1, 3, 5], gymTime: '18:00', plan: true, personalise: true };

/** Matches the service's ReminderContext. */
export interface ReminderContext {
  lastWorkoutDate?: string;
  streakWeeks?: number;
  nextRoutine?: string;
}

/** A day counts as trained once something in it is ticked (or filled in, for pre-v1.2 days). */
export function didTrain(s: Session): boolean {
  const p = bodyProgress(s);
  return p.warmup.done + p.workout.done + p.core.done > 0;
}

/**
 * Facts for personal reminders:
 * - last day with a workout actually done (a routine started but not ticked doesn't count),
 * - week streak counted over trained days,
 * - the routine coming up: one already planned for today or later that isn't done yet, else the rotation's next.
 */
export function reminderContext(sessions: Session[], templates: Template[], today: string): ReminderContext {
  const trained = sessions.filter((s) => s.date <= today && didTrain(s));
  const last = trained.reduce<string | undefined>((a, s) => (!a || s.date > a ? s.date : a), undefined);
  const planned = sessions
    .filter((s) => s.date >= today && s.routine && !didTrain(s))
    .sort((a, b) => a.date.localeCompare(b.date))[0]?.routine;
  const routine = planned ?? nextRoutine(trained, templates)?.name;
  const { streak } = weekStats(trained, today);
  return {
    ...(last ? { lastWorkoutDate: last } : {}),
    ...(trained.length ? { streakWeeks: streak } : {}),
    ...(routine ? { nextRoutine: routine.slice(0, 40) } : {}),
  };
}

export const contextKey = (c: ReminderContext) => JSON.stringify([c.lastWorkoutDate ?? '', c.streakWeeks ?? -1, c.nextRoutine ?? '']);

const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Monday-first order for the day picker. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function formatTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** "Mon, Wed, Fri at 6:00 PM", "Every day at …", or "No gym days picked". */
export function scheduleSummary(s: ReminderSettings): string {
  if (!s.days.length) return 'No gym days picked';
  const days = s.days.length === 7 ? 'Every day' : WEEK_ORDER.filter((d) => s.days.includes(d)).map((d) => SHORT[d]).join(', ');
  return `${days} at ${formatTime(s.gymTime)}`;
}

/** The time zone the service should schedule in. */
export const phoneTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
