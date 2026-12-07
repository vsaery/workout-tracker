export type Machine = 'treadmill' | 'bike' | 'other';
export type WeightMode = 'perSide' | 'total';
export type Measure = 'reps' | 'time';
export type SectionKey = 'warmup' | 'workout' | 'core';

export interface CardioEntry {
  id: string;
  machine: Machine;
  /** Name for 'other' machines, e.g. "Rower". */
  label?: string;
  durationSec?: number;
  speedKmh?: number;
  /** Treadmill incline in %. */
  inclinePct?: number;
  /** Bike resistance / level. */
  level?: number;
  /** Ticked as done (v1.2+). Undefined on older entries: done when filled in. */
  done?: boolean;
}

export interface WarmupExercise {
  id: string;
  name: string;
  sets?: number;
  reps?: number;
  /** Ticked as done (v1.2+). Undefined on older entries: done when filled in. */
  done?: boolean;
}

export interface SetEntry {
  id: string;
  reps?: number;
  /** Per side or total, depending on the exercise's weightMode. */
  weightKg?: number;
  durationSec?: number;
  /**
   * Ticked as done on the day. Undefined on sets saved before v1.2: those count as done when filled
   * (see setIsDone). New sets always carry an explicit boolean.
   */
  done?: boolean;
  /**
   * Drop set (v1.5): the same set carried on at lower weights, e.g. 8×15 → 4×10 → 2×7.5. Optional, no
   * migration. Counts toward volume and total reps; PRs, top weight and 1RM use the main part only.
   * Reps measure only. Done together with the set.
   */
  drops?: DropEntry[];
}

/** One step of a drop set: reps at a lower weight (same weight mode as the exercise). */
export interface DropEntry {
  id: string;
  reps?: number;
  weightKg?: number;
}

/** A strength or core exercise with individually logged sets. */
export interface StrengthEntry {
  id: string;
  name: string;
  weightMode: WeightMode;
  /** Bar / machine base weight added to per-side totals. */
  baseWeightKg?: number;
  measure: Measure;
  sets: SetEntry[];
  /** RPE 1-10. */
  rpe?: number;
}

export interface SessionBody {
  warmup: { cardio: CardioEntry[]; exercises: WarmupExercise[] };
  workout: { exercises: StrengthEntry[] };
  cooldown: { core: StrengthEntry[]; cardio: CardioEntry[] };
  notes: string;
  /** Name of the routine this day was started from (v1.2+). */
  routine?: string;
}

export interface Session extends SessionBody {
  /** Local calendar day, YYYY-MM-DD. One session per day; primary key. */
  date: string;
  createdAt: number;
  updatedAt: number;
}

export interface Template {
  id?: number;
  name: string;
  body: SessionBody;
  /** 'claude' when imported from a Claude reply (v1.2+). */
  source?: 'claude';
  createdAt: number;
  updatedAt: number;
}

export type Goal = 'strength' | 'muscle' | 'fatloss' | 'fitness' | 'endurance';
export type Experience = 'beginner' | 'intermediate' | 'advanced';

/** Training profile shared with Claude when asking for coaching. Stored in meta under 'profile'. */
export interface Profile {
  age?: number;
  sex?: 'male' | 'female' | 'other';
  heightCm?: number;
  weightKg?: number;
  goal?: Goal;
  experience?: Experience;
  daysPerWeek?: number;
  sessionMinutes?: number;
  equipment?: string;
  injuries?: string;
  notes?: string;
}

export interface MetaEntry {
  key: string;
  value: unknown;
}
