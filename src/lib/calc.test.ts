import { describe, expect, it } from 'vitest';
import type { Session, StrengthEntry } from '../types';
import {
  addToBests,
  bestsOf,
  buildLibrary,
  cloneBody,
  dropWeight,
  e1rm,
  emptyBody,
  entryStats,
  exerciseHistory,
  formatDuration,
  formatKg,
  isBodyEmpty,
  lastPerformance,
  normalizeName,
  prSets,
  setSummary,
  suggest,
  totalWeight,
} from './calc';

const strength = (over: Partial<StrengthEntry> = {}): StrengthEntry => ({
  id: 'e',
  name: 'Bench press',
  weightMode: 'total',
  measure: 'reps',
  sets: [],
  ...over,
});

const session = (date: string, exercises: StrengthEntry[], core: StrengthEntry[] = []): Session => ({
  ...emptyBody(),
  date,
  workout: { exercises },
  cooldown: { core, cardio: [] },
  createdAt: 0,
  updatedAt: 0,
});

describe('formatting', () => {
  it('formats kg without trailing zeros', () => {
    expect(formatKg(22.5)).toBe('22.5');
    expect(formatKg(20)).toBe('20');
    expect(formatKg(undefined)).toBe('');
  });
  it('formats durations', () => {
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(formatDuration(0)).toBe('');
  });
  it('normalizes names', () => {
    expect(normalizeName('  Bench   Press ')).toBe('bench press');
  });
});

describe('weights', () => {
  it('doubles per-side weight and adds the base', () => {
    expect(totalWeight({ weightMode: 'perSide', baseWeightKg: 20 }, { weightKg: 25 })).toBe(70);
    expect(totalWeight({ weightMode: 'perSide' }, { weightKg: 10 })).toBe(20);
    expect(totalWeight({ weightMode: 'total', baseWeightKg: 20 }, { weightKg: 50 })).toBe(50);
    expect(totalWeight({ weightMode: 'total' }, {})).toBeUndefined();
  });
  it('estimates 1RM', () => {
    expect(e1rm(100, 1)).toBe(100);
    expect(e1rm(100, 10)).toBeCloseTo(133.33, 1);
    expect(e1rm(100, 0)).toBe(0);
  });
  it('summarizes sets', () => {
    const e = strength({
      weightMode: 'perSide',
      sets: [
        { id: '1', reps: 10, weightKg: 20 },
        { id: '2', reps: 8, weightKg: 22.5 },
        { id: '3' },
      ],
    });
    expect(setSummary(e)).toBe('10×20, 8×22.5 kg/side');
    expect(setSummary(strength({ measure: 'time', sets: [{ id: '1', durationSec: 60 }] }))).toBe('1:00');
    expect(setSummary(strength({ sets: [{ id: '1', reps: 15 }] }))).toBe('15 reps');
  });
});

describe('bodies', () => {
  it('detects empty bodies', () => {
    expect(isBodyEmpty(emptyBody())).toBe(true);
    expect(isBodyEmpty({ ...emptyBody(), notes: 'tired' })).toBe(false);
  });
  it('clones with new ids and clears rpe', () => {
    const b = session('2026-01-01', [strength({ rpe: 8, sets: [{ id: 's1', reps: 5, weightKg: 100 }] })]);
    b.notes = 'hello';
    const c = cloneBody(b);
    expect(c.workout.exercises[0].id).not.toBe('e');
    expect(c.workout.exercises[0].sets[0].id).not.toBe('s1');
    expect(c.workout.exercises[0].sets[0].weightKg).toBe(100);
    expect(c.workout.exercises[0].rpe).toBeUndefined();
    expect(c.notes).toBe('');
  });
});

describe('library', () => {
  it('merges seed, templates and sessions; latest session settings win', () => {
    const lib = buildLibrary(
      [
        session('2026-01-02', [strength({ name: 'bench press', weightMode: 'total', sets: [{ id: 'a', reps: 5 }] })]),
        session('2026-01-01', [strength({ name: 'Bench Press', weightMode: 'perSide', sets: [{ id: 'a', reps: 5 }] })]),
      ],
      [],
      [{ name: 'Bench press', section: 'workout', weightMode: 'perSide' }, { name: 'Plank', section: 'core', measure: 'time' }],
    );
    const bench = lib.find((i) => i.key === 'bench press')!;
    expect(bench.weightMode).toBe('total');
    expect(bench.count).toBe(2);
    expect(bench.lastDate).toBe('2026-01-02');
    expect(lib.find((i) => i.key === 'plank')!.measure).toBe('time');
  });
  it('suggests same-section and prefix matches first', () => {
    const lib = buildLibrary([], [], [
      { name: 'Side plank', section: 'core' },
      { name: 'Plank', section: 'core' },
      { name: 'Plank row', section: 'workout' },
    ]);
    expect(suggest(lib, 'plank', 'core').map((i) => i.name)).toEqual(['Side plank', 'Plank row']);
    expect(suggest(lib, 'pla', 'core').map((i) => i.name)).toEqual(['Plank', 'Side plank', 'Plank row']);
  });
  it('remembers your own names: they come before starter names, all of them, minus the day', () => {
    const seed = Array.from({ length: 10 }, (_, i) => ({ name: `Starter ${i}`, section: 'workout' as const }));
    const lib = buildLibrary(
      [session('2026-01-01', [strength({ name: 'Pec deck', sets: [{ id: 'a', reps: 10 }] })])],
      [{ id: 1, name: 'Arms', body: { ...emptyBody(), workout: { exercises: [strength({ name: 'Cable curl' })] } }, createdAt: 1, updatedAt: 1 }],
      seed,
    );
    const names = suggest(lib, '', 'workout').map((i) => i.name);
    expect(names.slice(0, 2)).toEqual(['Pec deck', 'Cable curl']); // logged, then routine-only
    expect(names).toHaveLength(12); // not cut to a handful
    expect(lib.find((i) => i.key === 'starter 0')!.own).toBe(false);
    expect(suggest(lib, '', 'workout', new Set(['pec deck'])).map((i) => i.name)).not.toContain('Pec deck');
  });
});

describe('history and PRs', () => {
  const sessions = [
    session('2026-01-01', [strength({ sets: [{ id: 'a', reps: 5, weightKg: 100 }] })]),
    session('2026-01-03', [strength({ sets: [{ id: 'b', reps: 3, weightKg: 105 }] })]),
    session('2026-01-02', [], [strength({ name: 'Plank', measure: 'time', sets: [{ id: 'p', durationSec: 60 }] })]),
  ];

  it('collects history oldest first and finds last performance', () => {
    expect(exerciseHistory(sessions, 'bench press').map((p) => p.date)).toEqual(['2026-01-01', '2026-01-03']);
    expect(lastPerformance(sessions, 'bench press', '2026-01-03')!.date).toBe('2026-01-01');
    expect(lastPerformance(sessions, 'bench press', '2026-01-01')).toBeUndefined();
  });

  it('computes stats and bests', () => {
    const st = entryStats(strength({ sets: [{ id: '1', reps: 10, weightKg: 50 }, { id: '2', reps: 8, weightKg: 60 }] }));
    expect(st.topWeight).toBe(60);
    expect(st.volume).toBe(980);
    expect(st.totalReps).toBe(18);
    const b = bestsOf(exerciseHistory(sessions, 'bench press'));
    expect(b.topWeight).toBe(105);
    expect(b.bestE1rm).toBeCloseTo(116.67, 1);
    // Running bests, one entry at a time, end up the same as scanning the whole history.
    const running = {};
    for (const p of exerciseHistory(sessions, 'bench press')) addToBests(running, p.entry);
    expect(running).toEqual(b);
  });

  it('badges only the best set that beats the previous best', () => {
    const prev = { topWeight: 100, bestE1rm: 116.67 };
    const e = strength({
      sets: [
        { id: '1', reps: 5, weightKg: 102.5 },
        { id: '2', reps: 1, weightKg: 110 },
        { id: '3', reps: 8, weightKg: 100 },
      ],
    });
    const prs = prSets(e, prev, true);
    expect(prs.get('2')).toEqual(['weight']);
    expect(prs.get('3')).toEqual(['e1rm']); // 100 × 8 → 126.7
    expect(prs.has('1')).toBe(false);
  });

  it('gives no badges on first-ever log or when not beaten', () => {
    const e = strength({ sets: [{ id: '1', reps: 5, weightKg: 100 }] });
    expect(prSets(e, {}, false).size).toBe(0);
    expect(prSets(e, { topWeight: 100, bestE1rm: 117 }, true).size).toBe(0);
  });

  it('handles drop sets: one set, drops add volume and reps, PRs use the main part', () => {
    const e = strength({
      sets: [
        { id: '1', reps: 8, weightKg: 15, drops: [{ id: 'a', reps: 4, weightKg: 10 }, { id: 'b', reps: 2, weightKg: 7.5 }, { id: 'c' }] },
        { id: '2', reps: 6, weightKg: 15 },
      ],
    });
    expect(setSummary(e)).toBe('8×15 → 4×10 → 2×7.5, 6×15 kg');
    const st = entryStats(e);
    expect(st.volume).toBe(8 * 15 + 4 * 10 + 2 * 7.5 + 6 * 15);
    expect(st.totalReps).toBe(20);
    expect(st.maxReps).toBe(8);
    expect(st.topWeight).toBe(15);
    // A heavy-looking drop can't create a PR on its own: only main parts are badged.
    const prs = prSets(strength({ sets: [{ id: 'x', reps: 5, weightKg: 10, drops: [{ id: 'd', reps: 20, weightKg: 9 }] }] }), { maxReps: 6, topWeight: 12, bestE1rm: 20 }, true);
    expect(prs.size).toBe(0);
    // Per-side drops count both sides plus the bar.
    const ps = strength({ weightMode: 'perSide', baseWeightKg: 20, sets: [{ id: '1', reps: 5, weightKg: 20, drops: [{ id: 'a', reps: 5, weightKg: 10 }] }] });
    expect(entryStats(ps).volume).toBe(5 * 60 + 5 * 40);
    // Timed exercises ignore drops.
    expect(setSummary(strength({ measure: 'time', sets: [{ id: 't', durationSec: 30, drops: [{ id: 'z', reps: 3 }] }] }))).toBe('0:30');
  });

  it('suggests drop weights about 25% lighter, on plate steps', () => {
    expect(dropWeight(15, false)).toBe(10);
    expect(dropWeight(10, false)).toBe(7.5);
    expect(dropWeight(100, false)).toBe(75);
    expect(dropWeight(20, true)).toBe(15);
    expect(dropWeight(2.5, false)).toBe(0);
    expect(dropWeight(undefined, false)).toBeUndefined();
  });

  it('handles time and bodyweight PRs', () => {
    const plank = strength({ measure: 'time', sets: [{ id: 't', durationSec: 75 }] });
    expect(prSets(plank, { maxDuration: 60 }, true).get('t')).toEqual(['time']);
    const pullups = strength({ sets: [{ id: 'r', reps: 12 }] });
    expect(prSets(pullups, { maxReps: 10 }, true).get('r')).toEqual(['reps']);
  });
});
