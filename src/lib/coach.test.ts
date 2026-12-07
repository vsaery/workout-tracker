import { describe, expect, it } from 'vitest';
import type { Session } from '../types';
import { emptyBody } from './calc';
import { buildCoachPrompt, parseRoutines } from './coach';

const session = (date: string, kg: number): Session => ({
  ...emptyBody(),
  date,
  warmup: { cardio: [{ id: 'c', machine: 'treadmill', durationSec: 600, speedKmh: 6, inclinePct: 8 }], exercises: [] },
  workout: {
    exercises: [
      {
        id: 'b',
        name: 'Bench press',
        weightMode: 'perSide',
        baseWeightKg: 20,
        measure: 'reps',
        rpe: 8,
        sets: [{ id: 's', reps: 8, weightKg: kg }],
      },
    ],
  },
  cooldown: { core: [{ id: 'p', name: 'Plank', weightMode: 'total', measure: 'time', sets: [{ id: 't', durationSec: 60 }] }], cardio: [] },
  notes: 'felt strong',
  createdAt: 0,
  updatedAt: 0,
});

describe('buildCoachPrompt', () => {
  const sessions = [session('2026-09-01', 15), session('2026-11-20', 22.5), session('2026-12-02', 25)];
  const text = buildCoachPrompt(
    { age: 34, weightKg: 78, goal: 'muscle', experience: 'intermediate', daysPerWeek: 4, injuries: 'left knee' },
    sessions,
    { request: 'plan', weeks: 4, extra: 'I can only train mornings.', today: '2026-12-05' },
  );

  it('includes the profile, the request and recent sessions only', () => {
    expect(text).toContain('Body weight: 78 kg');
    expect(text).toContain('Main goal: Build muscle');
    expect(text).toContain('Injuries / limits: left knee');
    expect(text).toContain('Plan my next week of training (4 days)');
    expect(text).toContain('I can only train mornings.');
    expect(text).toContain('### 2026-12-02');
    expect(text).toContain('### 2026-11-20');
    expect(text).not.toContain('2026-09-01');
  });

  it('describes sets, bar weight, cardio, core, notes and the trend', () => {
    expect(text).toContain('Bench press: 8×25 kg/side (+20 kg bar), RPE 8');
    expect(text).toContain('Treadmill 10:00, 6 km/h, 8% incline');
    expect(text).toContain('Core: Plank: 1:00');
    expect(text).toContain('My notes: felt strong');
    expect(text).toContain('Bench press: 2× · heaviest set 65 → 70 kg total');
    expect(text).toContain('2 sessions, 0.5 per week');
  });

  it('asks for importable routine blocks', () => {
    expect(text).toContain('```workout-routine');
  });
});

describe('parseRoutines', () => {
  it('reads routine blocks out of a full Claude reply', () => {
    const reply = [
      'Great progress! Here is your plan.',
      '```workout-routine',
      JSON.stringify({
        name: 'Push A',
        warmup: { cardio: [{ machine: 'Treadmill', minutes: 8, speedKmh: 6, inclinePct: 6 }], exercises: [{ name: 'Arm circles', sets: 2, reps: 15 }] },
        workout: [{ name: 'Bench press', weightMode: 'perSide', barKg: 20, sets: [{ reps: 8, kg: 27.5 }, { reps: '8', kg: '27,5' }] }],
        core: [{ name: 'Plank', measure: 'time', sets: [{ seconds: 45 }] }],
        cooldown: [{ machine: 'rower', minutes: 5 }],
        notes: 'RPE 8',
      }),
      '```',
      'And day two:',
      '```workout-routine',
      JSON.stringify({ name: 'Pull A', workout: [{ name: 'Lat pulldown', sets: 3, reps: 10, kg: 50 }] }),
      '```',
    ].join('\n');
    const routines = parseRoutines(reply);
    expect(routines.map((r) => r.name)).toEqual(['Push A', 'Pull A']);

    const push = routines[0].body;
    expect(push.warmup.cardio[0]).toMatchObject({ machine: 'treadmill', durationSec: 480, speedKmh: 6, inclinePct: 6 });
    expect(push.warmup.exercises[0]).toMatchObject({ name: 'Arm circles', sets: 2, reps: 15 });
    expect(push.workout.exercises[0]).toMatchObject({ weightMode: 'perSide', baseWeightKg: 20, measure: 'reps' });
    expect(push.workout.exercises[0].sets.map((s) => [s.reps, s.weightKg])).toEqual([[8, 27.5], [8, 27.5]]);
    expect(push.cooldown.core[0]).toMatchObject({ measure: 'time' });
    expect(push.cooldown.core[0].sets[0].durationSec).toBe(45);
    expect(push.cooldown.cardio[0]).toMatchObject({ machine: 'other', label: 'rower', durationSec: 300 });
    expect(push.notes).toBe('RPE 8');

    const pull = routines[1].body.workout.exercises[0];
    expect(pull.sets).toHaveLength(3);
    expect(pull.sets[2]).toMatchObject({ reps: 10, weightKg: 50 });
  });

  it('reads drop sets, and the format example in the prompt imports', () => {
    const [r] = parseRoutines(JSON.stringify({ name: 'D', workout: [{ name: 'Curl', sets: [{ reps: 8, kg: 15, drops: [{ reps: 4, kg: '10' }, { reps: 2, weightKg: 7.5 }, {}] }] }] }));
    expect(r.body.workout.exercises[0].sets[0].drops?.map((d) => [d.reps, d.weightKg])).toEqual([[4, 10], [2, 7.5]]);
    const text = buildCoachPrompt({}, [], { request: 'plan', weeks: 4, today: '2026-12-05' });
    const block = /```workout-routine\n([\s\S]*?)\n```/.exec(text)![1];
    const [example] = parseRoutines(block);
    expect(example.body.workout.exercises[1].sets[1].drops).toHaveLength(2);
  });

  it('accepts plain JSON and arrays', () => {
    const routines = parseRoutines(JSON.stringify([{ name: 'A', workout: [{ name: 'Squat' }] }, { workout: [{ name: 'Row' }] }]));
    expect(routines.map((r) => r.name)).toEqual(['A', 'Routine from Claude 2']);
  });

  it('explains when nothing can be imported', () => {
    expect(() => parseRoutines('Just keep going, you are doing great!')).toThrow(/No routine found/);
    expect(() => parseRoutines('```workout-routine\n{ broken\n```')).toThrow(/No routine found/);
    expect(() => parseRoutines('```json\n{"name": "Empty"}\n```')).toThrow(/No routine found/);
  });
});
