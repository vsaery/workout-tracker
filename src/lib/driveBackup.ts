import type { WorkoutDB } from '../db';
import { createBackup, parseBackup, type BackupFile } from './backup';
import type { DriveClient, DriveFile } from './drive';

export const DRIVE_META_KEY = 'drive';
export const FOLDER_NAME = 'Workout Tracker backups';
export const LATEST_NAME = 'workout-backup-latest.json';
/** Dated copies kept in Drive (one per day with changes), besides the "latest" file. */
export const KEEP_DAILY = 30;
const DATED = /^workout-backup-\d{4}-\d{2}-\d{2}\.json$/;

export interface DriveState {
  connected: boolean;
  email?: string;
  lastBackupAt?: number;
  /** Fingerprint of the data last uploaded: unchanged data isn't uploaded again. */
  fingerprint?: string;
}

export async function getDriveState(db: WorkoutDB): Promise<DriveState | undefined> {
  return (await db.meta.get(DRIVE_META_KEY))?.value as DriveState | undefined;
}

export async function setDriveState(db: WorkoutDB, state: DriveState): Promise<void> {
  await db.meta.put({ key: DRIVE_META_KEY, value: state });
}

/** FNV-1a hash of the data (not the export time). */
export function fingerprint(b: Pick<BackupFile, 'sessions' | 'templates' | 'profile'>): string {
  const s = JSON.stringify([b.sessions, b.templates, b.profile ?? null]);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16) + ':' + s.length;
}

const isEmpty = (b: BackupFile) => b.sessions.length === 0 && b.templates.length === 0;

async function folderId(client: DriveClient): Promise<string> {
  return (await client.findFolder(FOLDER_NAME)) ?? (await client.createFolder(FOLDER_NAME));
}

export type BackupResult = 'uploaded' | 'unchanged' | 'empty';

/**
 * Uploads all data to Drive as the "latest" file plus today's dated copy, and prunes old dated
 * copies. Skips when nothing changed since the last upload, and never uploads an empty app (so a
 * fresh install can't overwrite a good backup before it's restored).
 */
export async function backupToDrive(
  db: WorkoutDB,
  client: DriveClient,
  opts: { today: string; force?: boolean },
): Promise<BackupResult> {
  const state = (await getDriveState(db)) ?? { connected: true };
  const backup = await createBackup(db);
  if (isEmpty(backup)) return 'empty';
  const fp = fingerprint(backup);
  if (!opts.force && fp === state.fingerprint) return 'unchanged';

  const content = JSON.stringify(backup);
  const folder = await folderId(client);
  const files = (await client.list(folder)).sort((a, b) => (b.modifiedTime ?? '').localeCompare(a.modifiedTime ?? ''));
  const daily = `workout-backup-${opts.today}.json`;
  for (const name of [LATEST_NAME, daily]) {
    const existing = files.find((f) => f.name === name);
    if (existing) await client.update(existing.id, content);
    else await client.create(folder, name, content);
  }
  // Same-name copies (left by two backups racing, e.g. from two windows): keep the newest of each.
  const seen = new Set<string>();
  const kept: DriveFile[] = [];
  for (const f of files) {
    if (f.name !== LATEST_NAME && !DATED.test(f.name)) continue;
    if (seen.has(f.name)) await client.remove(f.id);
    else {
      seen.add(f.name);
      kept.push(f);
    }
  }
  const older = kept
    .filter((f) => DATED.test(f.name) && f.name !== daily)
    .sort((a, b) => b.name.localeCompare(a.name))
    .slice(KEEP_DAILY - 1);
  for (const f of older) await client.remove(f.id);

  await setDriveState(db, { ...state, connected: true, fingerprint: fp, lastBackupAt: Date.now() });
  return 'uploaded';
}

export interface DriveBackupInfo extends DriveFile {
  label: string;
}

/** Backups in the app's Drive folder: "latest" first, then dated copies newest first. */
export async function listDriveBackups(client: DriveClient): Promise<DriveBackupInfo[]> {
  const folder = await client.findFolder(FOLDER_NAME);
  if (!folder) return [];
  const files = (await client.list(folder)).filter((f) => f.name === LATEST_NAME || DATED.test(f.name));
  return files
    .map((f) => ({ ...f, label: f.name === LATEST_NAME ? 'Latest' : f.name.slice(15, 25) }))
    .sort((a, b) => (a.name === LATEST_NAME ? -1 : b.name === LATEST_NAME ? 1 : b.name.localeCompare(a.name)));
}

export async function downloadDriveBackup(client: DriveClient, id: string): Promise<BackupFile> {
  return parseBackup(await client.download(id));
}

/** Marks the restored data as already in Drive, so it isn't uploaded straight back. */
export async function markInSync(db: WorkoutDB, backup: BackupFile): Promise<void> {
  const state = (await getDriveState(db)) ?? { connected: true };
  await setDriveState(db, { ...state, connected: true, fingerprint: fingerprint(backup) });
}
