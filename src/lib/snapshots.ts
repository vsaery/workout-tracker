import Dexie, { type EntityTable } from 'dexie';
import type { WorkoutDB } from '../db';
import { createBackup, parseBackup, restoreBackup } from './backup';

/**
 * Automatic safety copies of all data, kept in a separate IndexedDB database on the phone.
 * They protect against a bad app update or a bug, not against clearing browser data or losing the
 * phone: that is what backup files are for.
 *
 * The snapshot store's schema must never change in a breaking way: it holds the backup JSON as a
 * plain string so it doesn't depend on the main database's shape.
 */
export interface Snapshot {
  id?: number;
  createdAt: number;
  appVersion: string;
  reason: 'before-update' | 'daily' | 'before-restore' | 'manual';
  sessions: number;
  json: string;
}

export const MAX_SNAPSHOTS = 10;
const DAY_MS = 86_400_000;

export class SnapshotDB extends Dexie {
  snapshots!: EntityTable<Snapshot, 'id'>;
  constructor(name = 'workout-tracker-snapshots') {
    super(name);
    this.version(1).stores({ snapshots: '++id, createdAt' });
  }
}

export const snapshotDb = new SnapshotDB();

export async function takeSnapshot(
  db: WorkoutDB,
  reason: Snapshot['reason'],
  appVersion: string,
  sdb: SnapshotDB = snapshotDb,
): Promise<Snapshot | null> {
  const backup = await createBackup(db);
  if (backup.sessions.length === 0 && backup.templates.length === 0) return null;
  const snap: Snapshot = {
    createdAt: Date.now(),
    appVersion,
    reason,
    sessions: backup.sessions.length,
    json: JSON.stringify(backup),
  };
  snap.id = await sdb.snapshots.add(snap);
  // Keep the newest MAX_SNAPSHOTS.
  const old = await sdb.snapshots.orderBy('createdAt').reverse().offset(MAX_SNAPSHOTS).primaryKeys();
  if (old.length) await sdb.snapshots.bulkDelete(old);
  return snap;
}

/** Takes a daily snapshot if the newest one is more than a day old. Never throws. */
export async function dailySnapshot(db: WorkoutDB, appVersion: string, sdb: SnapshotDB = snapshotDb, now = Date.now()) {
  try {
    const newest = await sdb.snapshots.orderBy('createdAt').last();
    if (!newest || now - newest.createdAt > DAY_MS) await takeSnapshot(db, 'daily', appVersion, sdb);
  } catch (e) {
    console.warn('Snapshot failed', e);
  }
}

export async function listSnapshots(sdb: SnapshotDB = snapshotDb): Promise<Omit<Snapshot, 'json'>[]> {
  const all = await sdb.snapshots.orderBy('createdAt').reverse().toArray();
  return all.map(({ json: _json, ...meta }) => meta);
}

/** Restores a snapshot, first saving the current data as another snapshot so the restore can be undone. */
export async function restoreSnapshot(db: WorkoutDB, id: number, appVersion: string, sdb: SnapshotDB = snapshotDb) {
  const snap = await sdb.snapshots.get(id);
  if (!snap) throw new Error('That snapshot no longer exists.');
  const backup = parseBackup(snap.json);
  await takeSnapshot(db, 'before-restore', appVersion, sdb);
  await restoreBackup(db, backup);
}
