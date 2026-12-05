import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { WorkoutDB } from '../db';
import { emptyBody } from './calc';
import { dailySnapshot, listSnapshots, MAX_SNAPSHOTS, restoreSnapshot, SnapshotDB, takeSnapshot } from './snapshots';

const fresh = () => {
  const tag = Math.random().toString(36).slice(2);
  return { db: new WorkoutDB('t-main-' + tag), sdb: new SnapshotDB('t-snap-' + tag) };
};
const addSession = (db: WorkoutDB, date: string, notes = '') =>
  db.sessions.put({ ...emptyBody(), date, notes, createdAt: 1, updatedAt: 1 });

describe('snapshots', () => {
  it('skips empty data and keeps only the newest snapshots', async () => {
    const { db, sdb } = fresh();
    expect(await takeSnapshot(db, 'daily', '1.0.0', sdb)).toBeNull();
    await addSession(db, '2026-01-01');
    for (let i = 0; i < MAX_SNAPSHOTS + 3; i++) await takeSnapshot(db, 'daily', '1.0.0', sdb);
    expect(await sdb.snapshots.count()).toBe(MAX_SNAPSHOTS);
  });

  it('takes a daily snapshot only when the newest is over a day old', async () => {
    const { db, sdb } = fresh();
    await addSession(db, '2026-01-01');
    await dailySnapshot(db, '1.0.0', sdb);
    await dailySnapshot(db, '1.0.0', sdb);
    expect(await sdb.snapshots.count()).toBe(1);
    await dailySnapshot(db, '1.0.0', sdb, Date.now() + 2 * 86_400_000);
    expect(await sdb.snapshots.count()).toBe(2);
  });

  it('restores a snapshot and saves the current data first so it can be undone', async () => {
    const { db, sdb } = fresh();
    await addSession(db, '2026-01-01', 'original');
    const snap = await takeSnapshot(db, 'before-update', '1.0.0', sdb);
    await db.sessions.clear();
    await addSession(db, '2026-02-02', 'after a bad update');

    await restoreSnapshot(db, snap!.id!, '1.1.0', sdb);

    expect((await db.sessions.toArray()).map((s) => s.notes)).toEqual(['original']);
    const list = await listSnapshots(sdb);
    expect(list[0]).toMatchObject({ reason: 'before-restore', sessions: 1, appVersion: '1.1.0' });
    expect('json' in list[0]).toBe(false);
  });
});
