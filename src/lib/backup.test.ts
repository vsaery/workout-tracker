import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { WorkoutDB } from '../db';
import { emptyBody } from './calc';
import { createBackup, parseBackup, PROFILE_KEY, restoreBackup } from './backup';

describe('backup', () => {
  it('round-trips sessions and routines, replacing existing data', async () => {
    const db = new WorkoutDB('test-backup-' + Math.random());
    await db.sessions.put({ ...emptyBody(), date: '2026-01-01', notes: 'a', createdAt: 1, updatedAt: 1 });
    await db.templates.add({ name: 'Push', body: emptyBody(), createdAt: 1, updatedAt: 1 });
    await db.meta.put({ key: PROFILE_KEY, value: { age: 30, goal: 'strength' } });

    const text = JSON.stringify(await createBackup(db));

    await db.sessions.put({ ...emptyBody(), date: '2026-02-02', notes: 'b', createdAt: 2, updatedAt: 2 });
    await db.meta.put({ key: PROFILE_KEY, value: { age: 99 } });
    await restoreBackup(db, parseBackup(text));

    const sessions = await db.sessions.toArray();
    expect(sessions.map((s) => s.date)).toEqual(['2026-01-01']);
    expect((await db.templates.toArray()).map((t) => t.name)).toEqual(['Push']);
    expect((await db.meta.get(PROFILE_KEY))?.value).toEqual({ age: 30, goal: 'strength' });
    db.close();
  });

  it('rejects files that are not backups', () => {
    expect(() => parseBackup('nope')).toThrow(/not valid JSON/);
    expect(() => parseBackup('{"app":"other"}')).toThrow(/not a Workout Tracker backup/);
    expect(() =>
      parseBackup(JSON.stringify({ app: 'workout-tracker', version: 1, sessions: [{ date: 'x' }], templates: [] })),
    ).toThrow(/damaged session/);
    expect(() => parseBackup(JSON.stringify({ app: 'workout-tracker', version: 99, sessions: [], templates: [] }))).toThrow(
      /newer version/,
    );
  });
});
