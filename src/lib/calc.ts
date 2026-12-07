import type {
  DropEntry,
  Measure,
  SectionKey,
  Session,
  SessionBody,
  SetEntry,
  StrengthEntry,
  Template,
  WeightMode,
} from '../types';
import { newId } from './ids';

// ---------- formatting ----------

export function formatKg(n: number | undefined): string {
  if (n === undefined || Number.isNaN(n)) return '';
  return String(Math.round(n * 100) / 100);
}

export function formatDuration(sec: number | undefined): string {
  if (sec === undefined || sec <= 0) return '';
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const ss = String(r).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

// ---------- weights ----------

/** Total load for a set: per-side × 2 + base weight, or the entered total. */
export function totalWeight(
  entry: Pick<StrengthEntry, 'weightMode' | 'baseWeightKg'>,
  set: Pick<SetEntry, 'weightKg'>,
): number | undefined {
  if (set.weightKg === undefined) return undefined;
  if (entry.weightMode === 'perSide') return set.weightKg * 2 + (entry.baseWeightKg ?? 0);
  return set.weightKg;
}

/** Estimated one-rep max (Epley). */
export function e1rm(weight: number, reps: number): number {
  if (reps <= 0 || weight <= 0) return 0;
  if (reps === 1) return weight;
  return weight * (1 + reps / 30);
}

export function setSummary(entry: StrengthEntry): string {
  const done = entry.sets.filter(isSetFilled);
  if (done.length === 0) return '';
  const parts = done.map((s) => {
    if (entry.measure === 'time') {
      const t = formatDuration(s.durationSec);
      return s.weightKg !== undefined ? `${t} @ ${formatKg(s.weightKg)}` : t;
    }
    const one = (reps: number | undefined, kg: number | undefined) => (kg !== undefined ? `${reps ?? 0}×${formatKg(kg)}` : `${reps ?? 0}`);
    return [one(s.reps, s.weightKg), ...filledDrops(s).map((d) => one(d.reps, d.weightKg))].join(' → ');
  });
  const hasWeight = done.some((s) => s.weightKg !== undefined);
  const unit = hasWeight ? (entry.weightMode === 'perSide' ? ' kg/side' : ' kg') : entry.measure === 'reps' ? ' reps' : '';
  return parts.join(', ') + unit;
}

/** A set's drops that hold a value (reps measure only). */
export function filledDrops(s: SetEntry): DropEntry[] {
  return (s.drops ?? []).filter((d) => d.reps !== undefined || d.weightKg !== undefined);
}

/**
 * A suggested next drop weight: about 25% lighter, rounded down to plates (2.5 kg total, 1.25 kg per
 * side); undefined without a starting weight.
 */
export function dropWeight(kg: number | undefined, perSide: boolean): number | undefined {
  if (kg === undefined || kg <= 0) return undefined;
  const step = perSide ? 1.25 : 2.5;
  let next = Math.floor((kg * 0.75) / step + 1e-9) * step;
  if (next >= kg) next = kg - step;
  return Math.max(0, Math.round(next * 100) / 100);
}

export function isSetFilled(s: SetEntry): boolean {
  return s.reps !== undefined || s.weightKg !== undefined || s.durationSec !== undefined;
}

// ---------- session bodies ----------

export function emptyBody(): SessionBody {
  return {
    warmup: { cardio: [], exercises: [] },
    workout: { exercises: [] },
    cooldown: { core: [], cardio: [] },
    notes: '',
  };
}

export function isBodyEmpty(b: SessionBody): boolean {
  return (
    b.warmup.cardio.length === 0 &&
    b.warmup.exercises.length === 0 &&
    b.workout.exercises.length === 0 &&
    b.cooldown.core.length === 0 &&
    b.cooldown.cardio.length === 0 &&
    b.notes.trim() === ''
  );
}

export function bodyOf(s: SessionBody): SessionBody {
  return { warmup: s.warmup, workout: s.workout, cooldown: s.cooldown, notes: s.notes, ...(s.routine ? { routine: s.routine } : {}) };
}

/**
 * Deep copy with fresh ids. RPE is cleared: it belongs to the day it was done.
 * Notes are cleared too unless keepNotes (routine notes are useful on the day you start from it).
 */
export function cloneBody(b: SessionBody, opts: { keepNotes?: boolean } = {}): SessionBody {
  const cloneStrength = (e: StrengthEntry): StrengthEntry => ({
    ...e,
    id: newId(),
    rpe: undefined,
    sets: e.sets.map((s) => ({ ...s, id: newId(), done: false, ...(s.drops ? { drops: s.drops.map((d) => ({ ...d, id: newId() })) } : {}) })),
  });
  return {
    warmup: {
      cardio: b.warmup.cardio.map((c) => ({ ...c, id: newId(), done: false })),
      exercises: b.warmup.exercises.map((e) => ({ ...e, id: newId(), done: false })),
    },
    workout: { exercises: b.workout.exercises.map(cloneStrength) },
    cooldown: {
      core: b.cooldown.core.map(cloneStrength),
      cardio: b.cooldown.cardio.map((c) => ({ ...c, id: newId(), done: false })),
    },
    notes: opts.keepNotes ? b.notes : '',
    ...(b.routine ? { routine: b.routine } : {}),
  };
}

/** A set counts as done when ticked; sets from before v1.2 (no flag) count as done when filled. */
export function setIsDone(s: SetEntry): boolean {
  return s.done ?? isSetFilled(s);
}

/** A day's or routine's strength entries: workout exercises, then core. */
export const strengthEntries = (b: SessionBody): StrengthEntry[] => [...b.workout.exercises, ...b.cooldown.core];

export function bodyHeadline(b: SessionBody): string {
  const names = strengthEntries(b).map((e) => e.name).filter(Boolean);
  if (names.length === 0) {
    const cardio = b.warmup.cardio.length + b.cooldown.cardio.length;
    return cardio > 0 ? 'Cardio' : b.warmup.exercises.length > 0 ? 'Warm-up' : 'Notes only';
  }
  return names.slice(0, 4).join(', ') + (names.length > 4 ? ` +${names.length - 4}` : '');
}

// ---------- exercise library ----------

export interface LibraryItem {
  name: string;
  key: string;
  section: SectionKey;
  weightMode: WeightMode;
  measure: Measure;
  baseWeightKg?: number;
  count: number;
  lastDate?: string;
  /** Used in a logged day or a routine (not just a starter name). */
  own: boolean;
}

export interface SeedExercise {
  name: string;
  section: SectionKey;
  weightMode?: WeightMode;
  measure?: Measure;
}

/** Library derived from seeds, templates and sessions; the most recent use wins for settings. */
export function buildLibrary(
  sessions: Session[],
  templates: Template[],
  seed: SeedExercise[],
): LibraryItem[] {
  const map = new Map<string, LibraryItem>();
  const put = (
    name: string,
    section: SectionKey,
    opts: { weightMode?: WeightMode; measure?: Measure; baseWeightKg?: number },
    date?: string,
    counts = false,
    own = false,
  ) => {
    const key = normalizeName(name);
    if (!key) return;
    const prev = map.get(key);
    map.set(key, {
      name: name.trim(),
      key,
      section,
      weightMode: opts.weightMode ?? prev?.weightMode ?? 'total',
      measure: opts.measure ?? prev?.measure ?? 'reps',
      baseWeightKg: opts.baseWeightKg ?? prev?.baseWeightKg,
      count: (prev?.count ?? 0) + (counts ? 1 : 0),
      lastDate: date ?? prev?.lastDate,
      own: own || (prev?.own ?? false),
    });
  };
  const addBody = (b: SessionBody, date?: string, counts = false) => {
    b.warmup.exercises.forEach((e) => put(e.name, 'warmup', {}, date, counts, true));
    b.workout.exercises.forEach((e) => put(e.name, 'workout', e, date, counts, true));
    b.cooldown.core.forEach((e) => put(e.name, 'core', e, date, counts, true));
  };
  seed.forEach((s) => put(s.name, s.section, s));
  templates.forEach((t) => addBody(t.body));
  [...sessions].sort((a, b) => a.date.localeCompare(b.date)).forEach((s) => addBody(s, s.date, true));
  return [...map.values()];
}

/**
 * Suggestions for an autocomplete box (a scrollable list, so not cut to a few): same section first,
 * then names starting with the query, then your own names (logged or in a routine) before starter
 * names, most used, most recent, A–Z. `exclude` drops names already on the day being edited.
 */
export function suggest(lib: LibraryItem[], query: string, section: SectionKey, exclude?: ReadonlySet<string>, limit = 60): LibraryItem[] {
  const q = normalizeName(query);
  return lib
    .filter((i) => (q ? i.key.includes(q) && i.key !== q : true) && !exclude?.has(i.key))
    .sort((a, b) => {
      const sa = a.section === section ? 0 : 1;
      const sb = b.section === section ? 0 : 1;
      if (sa !== sb) return sa - sb;
      const pa = q && a.key.startsWith(q) ? 0 : 1;
      const pb = q && b.key.startsWith(q) ? 0 : 1;
      if (pa !== pb) return pa - pb;
      if (a.own !== b.own) return a.own ? -1 : 1;
      if (a.count !== b.count) return b.count - a.count;
      const la = a.lastDate ?? '';
      const lb = b.lastDate ?? '';
      if (la !== lb) return lb.localeCompare(la);
      return a.name.localeCompare(b.name);
    })
    .slice(0, limit);
}

// ---------- history, stats and PRs ----------

export interface HistoryPoint {
  date: string;
  entry: StrengthEntry;
}

/** Every logged instance of an exercise (workout + core), oldest first. */
export function exerciseHistory(sessions: Session[], key: string): HistoryPoint[] {
  const out: HistoryPoint[] = [];
  for (const s of sessions) {
    for (const e of strengthEntries(s)) {
      if (normalizeName(e.name) === key && e.sets.some(isSetFilled)) out.push({ date: s.date, entry: e });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export function lastPerformance(sessions: Session[], key: string, beforeDate: string): HistoryPoint | undefined {
  const h = exerciseHistory(sessions, key).filter((p) => p.date < beforeDate);
  return h[h.length - 1];
}

export interface EntryStats {
  topWeight?: number;
  bestE1rm?: number;
  volume: number;
  maxReps?: number;
  totalReps: number;
  maxDuration?: number;
}

export function entryStats(entry: StrengthEntry): EntryStats {
  const st: EntryStats = { volume: 0, totalReps: 0 };
  for (const s of entry.sets) {
    const w = totalWeight(entry, s);
    const reps = s.reps ?? 0;
    st.totalReps += reps;
    if (s.reps !== undefined) st.maxReps = Math.max(st.maxReps ?? 0, s.reps);
    if (s.durationSec !== undefined) st.maxDuration = Math.max(st.maxDuration ?? 0, s.durationSec);
    if (w !== undefined && w > 0) {
      st.topWeight = Math.max(st.topWeight ?? 0, w);
      if (reps > 0) {
        st.volume += w * reps;
        st.bestE1rm = Math.max(st.bestE1rm ?? 0, e1rm(w, reps));
      }
    }
    if (entry.measure === 'reps') {
      for (const d of filledDrops(s)) {
        st.totalReps += d.reps ?? 0;
        const dw = totalWeight(entry, d);
        if (dw !== undefined && dw > 0 && d.reps) st.volume += dw * d.reps;
      }
    }
  }
  return st;
}

export interface Bests {
  topWeight?: number;
  bestE1rm?: number;
  maxReps?: number;
  maxDuration?: number;
  maxVolume?: number;
}

const maxOpt = (a: number | undefined, b: number | undefined) =>
  a === undefined ? b : b === undefined ? a : Math.max(a, b);

/** Folds one more entry into running bests (changes and returns `b`), so history is walked once. */
export function addToBests(b: Bests, entry: StrengthEntry): Bests {
  const st = entryStats(entry);
  b.topWeight = maxOpt(b.topWeight, st.topWeight);
  b.bestE1rm = maxOpt(b.bestE1rm, st.bestE1rm);
  b.maxReps = maxOpt(b.maxReps, st.maxReps);
  b.maxDuration = maxOpt(b.maxDuration, st.maxDuration);
  b.maxVolume = maxOpt(b.maxVolume, st.volume > 0 ? st.volume : undefined);
  return b;
}

export function bestsOf(points: HistoryPoint[]): Bests {
  const b: Bests = {};
  for (const p of points) addToBests(b, p.entry);
  return b;
}

export type PRKind = 'weight' | 'e1rm' | 'reps' | 'time';

/**
 * PR badges for one exercise entry against the best from earlier days.
 * The single best set per metric is badged, and only when it beats the previous best.
 * No badges the first time an exercise is ever logged.
 */
export function prSets(entry: StrengthEntry, prev: Bests, hasHistory: boolean): Map<string, PRKind[]> {
  const out = new Map<string, PRKind[]>();
  if (!hasHistory) return out;
  const add = (id: string, k: PRKind) => out.set(id, [...(out.get(id) ?? []), k]);
  const pick = (value: (s: SetEntry) => number | undefined, previous: number | undefined, kind: PRKind) => {
    let best: { id: string; v: number } | undefined;
    for (const s of entry.sets) {
      const v = value(s);
      if (v !== undefined && v > 0 && (!best || v > best.v)) best = { id: s.id, v };
    }
    if (best && (previous === undefined || best.v > previous + 1e-9)) add(best.id, kind);
  };
  const weighted = entry.sets.some((s) => s.weightKg !== undefined && s.weightKg > 0);
  if (weighted) {
    pick((s) => totalWeight(entry, s), prev.topWeight, 'weight');
    pick((s) => {
      const w = totalWeight(entry, s);
      return w !== undefined && s.reps ? e1rm(w, s.reps) : undefined;
    }, prev.bestE1rm, 'e1rm');
  } else if (entry.measure === 'time') {
    pick((s) => s.durationSec, prev.maxDuration, 'time');
  } else {
    pick((s) => s.reps, prev.maxReps, 'reps');
  }
  // Drop the e1RM badge where it duplicates a weight PR on the same set: one badge is enough.
  for (const [id, kinds] of out) {
    if (kinds.includes('weight') && kinds.includes('e1rm')) out.set(id, ['weight']);
  }
  return out;
}

export function prLabel(kinds: PRKind[]): string {
  const k = kinds[0];
  return k === 'weight' ? 'Heaviest' : k === 'e1rm' ? 'Best e1RM' : k === 'reps' ? 'Most reps' : 'Longest';
}
