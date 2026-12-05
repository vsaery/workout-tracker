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
}

export interface WarmupExercise {
  id: string;
  name: string;
  sets?: number;
  reps?: number;
}

export interface SetEntry {
  id: string;
  reps?: number;
  /** Per side or total, depending on the exercise's weightMode. */
  weightKg?: number;
  durationSec?: number;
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
