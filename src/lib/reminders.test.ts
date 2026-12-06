import { describe, expect, it } from 'vitest';
import type { Session, StrengthEntry, Template } from '../types';
import { emptyBody } from './calc';
import { contextKey, didTrain, reminderContext, scheduleSummary } from './reminders';

const ex = (name: string, done?: boolean): StrengthEntry => ({
  id: name,
  name,
  weightMode: 'total',
  measure: 'reps',
  sets: [{ id: 's', reps: 10, weightKg: 20, ...(done === undefined ? {} : { done }) }],
});
const day = (date: string, names: string[], opts: { done?: boolean; routine?: string } = {}): Session => ({
  ...emptyBody(),
  workout: { exercises: names.map((n) => ex(n, opts.done)) },
  ...(opts.routine ? { routine: opts.routine } : {}),
  date,
  createdAt: 1,
  updatedAt: 1,
});
const tpl = (id: number, name: string, names: string[]): Template => ({ id, name, body: { ...emptyBody(), workout: { exercises: names.map((n) => ex(n)) } }, createdAt: 1, updatedAt: 1 });

const templates = [tpl(1, 'Push day', ['Bench press', 'Dips']), tpl(2, 'Pull day', ['Deadlift', 'Row']), tpl(3, 'Leg day', ['Squat', 'Lunge'])];

describe('reminder context', () => {
  it('counts a day as trained only once something is ticked (or filled, for old days)', () => {
    expect(didTrain(day('2026-12-07', ['Squat'], { done: true }))).toBe(true);
    expect(didTrain(day('2026-12-07', ['Squat']))).toBe(true); // pre-v1.2: filled = done
    expect(didTrain(day('2026-12-07', ['Squat'], { done: false }))).toBe(false); // routine started, nothing ticked
  });

  it('gives last workout, streak and the next routine in the rotation', () => {
    const sessions = [
      day('2026-11-30', ['Bench press', 'Dips'], { done: true, routine: 'Push day' }),
      day('2026-12-02', ['Deadlift', 'Row'], { done: true, routine: 'Pull day' }),
      day('2026-12-04', ['Bench press', 'Dips'], { done: true, routine: 'Push day' }),
    ];
    expect(reminderContext(sessions, templates, '2026-12-07')).toEqual({ lastWorkoutDate: '2026-12-04', streakWeeks: 1, nextRoutine: 'Leg day' });
  });

  it('prefers a routine already planned for today or later, and ignores it as a workout', () => {
    const sessions = [
      day('2026-12-04', ['Squat', 'Lunge'], { done: true, routine: 'Leg day' }),
      day('2026-12-08', ['Deadlift', 'Row'], { done: false, routine: 'Pull day' }), // planned for tomorrow
    ];
    const c = reminderContext(sessions, templates, '2026-12-07');
    expect(c.nextRoutine).toBe('Pull day');
    expect(c.lastWorkoutDate).toBe('2026-12-04');
  });

  it('is empty for a new user, and its key changes only when the facts do', () => {
    expect(reminderContext([], [], '2026-12-07')).toEqual({});
    expect(contextKey({ streakWeeks: 2 })).toBe(contextKey({ streakWeeks: 2 }));
    expect(contextKey({ streakWeeks: 2 })).not.toBe(contextKey({ streakWeeks: 3 }));
  });
});

describe('schedule summary', () => {
  it('lists days Monday first', () => {
    expect(scheduleSummary({ days: [5, 1, 3], gymTime: '18:00', plan: true, personalise: true })).toMatch(/^Mon, Wed, Fri at 6:00/);
    expect(scheduleSummary({ days: [0, 1, 2, 3, 4, 5, 6], gymTime: '07:30', plan: true, personalise: true })).toMatch(/^Every day at 7:30/);
    expect(scheduleSummary({ days: [], gymTime: '07:30', plan: true, personalise: true })).toBe('No gym days picked');
  });
});
