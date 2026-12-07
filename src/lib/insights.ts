import type { CardioEntry, Session, SessionBody, StrengthEntry, Template, WarmupExercise } from '../types';
import {
  addToBests,
  entryStats,
  formatDuration,
  formatKg,
  isSetFilled,
  normalizeName,
  prSets,
  setIsDone,
  type Bests,
  type HistoryPoint,
} from './calc';
import { parseDateKey, toDateKey } from './dates';

// ---------- progress through a day ----------

export interface Progress {
  done: number;
  total: number;
}

export function entryProgress(e: StrengthEntry): Progress {
  return { done: e.sets.filter(setIsDone).length, total: e.sets.length };
}

export const isEntryComplete = (e: StrengthEntry) => e.sets.length > 0 && e.sets.every(setIsDone);

export const cardioHasData = (c: CardioEntry) =>
  c.durationSec !== undefined || c.speedKmh !== undefined || c.inclinePct !== undefined || c.level !== undefined;

export const warmupHasData = (w: WarmupExercise) => w.reps !== undefined || w.sets !== undefined;

/** Ticked, or for entries from before v1.2 (no flag), filled in. */
export const cardioDone = (c: CardioEntry) => c.done ?? cardioHasData(c);
export const warmupDone = (w: WarmupExercise) => w.done ?? warmupHasData(w);

const sumProgress = (list: Progress[]): Progress =>
  list.reduce((a, p) => ({ done: a.done + p.done, total: a.total + p.total }), { done: 0, total: 0 });

/** Progress per section: warm-up and cardio items count when filled in; strength by sets done. */
export function bodyProgress(b: SessionBody): { warmup: Progress; workout: Progress; core: Progress } {
  const warmItems = [...b.warmup.cardio.map(cardioDone), ...b.warmup.exercises.map(warmupDone)];
  return {
    warmup: { done: warmItems.filter(Boolean).length, total: warmItems.length },
    workout: sumProgress(b.workout.exercises.map(entryProgress)),
    core: sumProgress([
      ...b.cooldown.core.map(entryProgress),
      ...b.cooldown.cardio.map((c) => ({ done: cardioDone(c) ? 1 : 0, total: 1 })),
    ]),
  };
}

// ---------- routines ----------

const exerciseKeys = (b: SessionBody) =>
  new Set([...b.workout.exercises, ...b.cooldown.core].map((e) => normalizeName(e.name)).filter(Boolean));

/**
 * The routine a day was based on: the stored name (v1.2+), or for older days the routine whose
 * exercises overlap most with the day's (at least 60% of the combined names).
 */
export function routineOf(body: SessionBody, templates: Template[]): string | undefined {
  if (body.routine) return body.routine;
  const keys = exerciseKeys(body);
  if (keys.size === 0) return undefined;
  let best: { name: string; score: number } | undefined;
  for (const t of templates) {
    const tk = exerciseKeys(t.body);
    if (tk.size === 0) continue;
    let common = 0;
    for (const k of keys) if (tk.has(k)) common++;
    const score = common / (keys.size + tk.size - common);
    if (score >= 0.6 && (!best || score > best.score)) best = { name: t.name, score };
  }
  return best?.name;
}

/** Most recent date each routine (by name) was done. */
export function routineLastDone(sessions: Session[], templates: Template[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const s of sessions) {
    const r = routineOf(s, templates);
    if (r && (out.get(r) ?? '') < s.date) out.set(r, s.date);
  }
  return out;
}

/** The routine due next in the rotation: never done first, then the one done longest ago. */
export function nextRoutine(sessions: Session[], templates: Template[]): Template | undefined {
  const last = routineLastDone(sessions, templates);
  const candidates = templates.filter((t) => exerciseKeys(t.body).size > 0 || t.body.warmup.cardio.length > 0);
  return [...candidates].sort((a, b) => (last.get(a.name) ?? '').localeCompare(last.get(b.name) ?? '') || a.name.localeCompare(b.name))[0];
}

export const exerciseNames = (b: SessionBody) =>
  [...b.workout.exercises, ...b.cooldown.core].map((e) => e.name.trim()).filter(Boolean);

// ---------- PRs over time ----------

export interface PrEvent {
  date: string;
  key: string;
  name: string;
  /** Best value that day, formatted (e.g. "95 kg", "1:15", "12 reps"). */
  label: string;
}

export function bestLabel(entry: StrengthEntry): string {
  const st = entryStats(entry);
  if (st.topWeight) return `${formatKg(st.topWeight)} kg`;
  if (entry.measure === 'time' && st.maxDuration) return formatDuration(st.maxDuration);
  if (st.maxReps) return `${st.maxReps} reps`;
  return '';
}

/** Every exercise entry that set a PR against earlier days, oldest first. */
export function prTimeline(sessions: Session[]): PrEvent[] {
  const out: PrEvent[] = [];
  // Running bests per exercise from the days so far (one pass, not a re-scan per entry).
  const bests = new Map<string, Bests>();
  for (const s of [...sessions].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const e of [...s.workout.exercises, ...s.cooldown.core]) {
      const key = normalizeName(e.name);
      if (!key || !e.sets.some(isSetFilled)) continue;
      const prev = bests.get(key);
      if (prSets(e, prev ?? {}, prev !== undefined).size > 0) out.push({ date: s.date, key, name: e.name.trim(), label: bestLabel(e) });
      bests.set(key, addToBests(prev ?? {}, e));
    }
  }
  return out;
}

export function prCountByDate(events: PrEvent[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of events) out.set(e.date, (out.get(e.date) ?? 0) + 1);
  return out;
}

export function daysAgoKey(today: string, days: number): string {
  const d = parseDateKey(today);
  d.setDate(d.getDate() - days);
  return toDateKey(d);
}

// ---------- weekly stats ----------

/** Monday of the week containing the date, as a date key. */
export function weekStart(date: string): string {
  const d = parseDateKey(date);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toDateKey(d);
}

export function filledSetCount(b: SessionBody): number {
  return [...b.workout.exercises, ...b.cooldown.core].reduce((a, e) => a + e.sets.filter(isSetFilled).length, 0);
}

/** Workouts and sets this week, and how many weeks in a row (up to this one) had a workout. */
export function weekStats(sessions: Session[], today: string): { workouts: number; sets: number; streak: number } {
  const thisWeek = weekStart(today);
  const inWeek = sessions.filter((s) => s.date >= thisWeek && s.date <= today);
  const weeks = new Set(sessions.filter((s) => s.date <= today).map((s) => weekStart(s.date)));
  let streak = 0;
  // A week with no workout yet doesn't break the streak until it's over.
  let w = weeks.has(thisWeek) ? thisWeek : daysAgoKey(thisWeek, 7);
  while (weeks.has(w)) {
    streak++;
    w = daysAgoKey(w, 7);
  }
  return { workouts: inWeek.length, sets: inWeek.reduce((a, s) => a + filledSetCount(s), 0), streak };
}

export function avgRpe(history: HistoryPoint[]): number | undefined {
  const r = history.map((p) => p.entry.rpe).filter((x): x is number => x !== undefined);
  return r.length ? r.reduce((a, b) => a + b, 0) / r.length : undefined;
}
