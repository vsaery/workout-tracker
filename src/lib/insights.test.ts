import { describe, expect, it } from 'vitest';
import type { Session, SessionBody, StrengthEntry, Template } from '../types';
import { cloneBody, emptyBody, setIsDone } from './calc';
import { bodyProgress, nextRoutine, prCountByDate, prTimeline, routineOf, weekStart, weekStats } from './insights';

const ex = (name: string, sets: { reps?: number; weightKg?: number; done?: boolean }[]): StrengthEntry => ({
  id: name,
  name,
  weightMode: 'total',
  measure: 'reps',
  sets: sets.map((s, i) => ({ id: name + i, ...s })),
});
const body = (...exercises: StrengthEntry[]): SessionBody => ({ ...emptyBody(), workout: { exercises } });
const session = (date: string, b: SessionBody): Session => ({ ...b, date, createdAt: 0, updatedAt: 0 });
const tpl = (name: string, ...names: string[]): Template => ({
  name,
  body: body(...names.map((n) => ex(n, [{}]))),
  createdAt: 0,
  updatedAt: 0,
});

describe('done sets', () => {
  it('counts old filled sets as done, and respects the flag on new ones', () => {
    expect(setIsDone({ id: 'a', reps: 5 })).toBe(true);
    expect(setIsDone({ id: 'a' })).toBe(false);
    expect(setIsDone({ id: 'a', reps: 5, done: false })).toBe(false);
    expect(setIsDone({ id: 'a', done: true })).toBe(true);
  });

  it('cloning a body for a new day resets done and keeps the routine name', () => {
    const b = cloneBody({ ...body(ex('Squat', [{ reps: 5, weightKg: 100 }])), routine: 'Leg day' });
    expect(b.workout.exercises[0].sets[0].done).toBe(false);
    expect(b.routine).toBe('Leg day');
  });

  it('reports progress per section', () => {
    const p = bodyProgress(body(ex('Squat', [{ reps: 5, done: true }, { reps: 5, done: false }])));
    expect(p.workout).toEqual({ done: 1, total: 2 });
    expect(p.warmup).toEqual({ done: 0, total: 0 });
  });
});

describe('routines', () => {
  const templates = [tpl('Push', 'Bench press', 'Dips'), tpl('Legs', 'Squat', 'Leg press')];

  it('uses the stored routine name, or infers it from overlapping exercises', () => {
    expect(routineOf({ ...body(), routine: 'Push' }, templates)).toBe('Push');
    expect(routineOf(body(ex('squat', [{ reps: 5 }]), ex('Leg press', [{ reps: 5 }])), templates)).toBe('Legs');
    expect(routineOf(body(ex('Curl', [{ reps: 5 }])), templates)).toBeUndefined();
  });

  it('suggests the routine done longest ago, never-done first', () => {
    const sessions = [session('2026-12-01', { ...body(), routine: 'Push' }), session('2026-12-03', { ...body(), routine: 'Legs' })];
    expect(nextRoutine(sessions, templates)?.name).toBe('Push');
    expect(nextRoutine(sessions, [...templates, tpl('Pull', 'Row')])?.name).toBe('Pull');
  });
});

describe('PRs and weekly stats', () => {
  it('finds PR days, skipping the first time an exercise is logged', () => {
    const sessions = [
      session('2026-11-01', body(ex('Bench', [{ reps: 5, weightKg: 80 }]))),
      session('2026-11-03', body(ex('Bench', [{ reps: 5, weightKg: 85 }]))),
      session('2026-11-05', body(ex('Bench', [{ reps: 5, weightKg: 82 }]))),
    ];
    const events = prTimeline(sessions);
    expect(events.map((e) => [e.date, e.label])).toEqual([['2026-11-03', '85 kg']]);
    expect(prCountByDate(events).get('2026-11-03')).toBe(1);
  });

  it('counts this week and the week streak (Monday-first)', () => {
    expect(weekStart('2026-12-05')).toBe('2026-11-30');
    const sessions = [
      session('2026-11-18', body(ex('A', [{ reps: 5 }]))),
      session('2026-11-25', body(ex('A', [{ reps: 5 }, { reps: 5 }]))),
      session('2026-12-01', body(ex('A', [{ reps: 5 }]))),
      session('2026-12-04', body(ex('A', [{ reps: 5 }, { reps: 5 }, {}]))),
    ];
    expect(weekStats(sessions, '2026-12-05')).toEqual({ workouts: 2, sets: 3, streak: 3 });
    // A new week with nothing logged yet keeps last week's streak.
    expect(weekStats(sessions, '2026-12-07').streak).toBe(3);
  });
});
