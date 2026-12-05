import type { WorkoutDB } from '../db';
import type { Profile, Session, Template } from '../types';
import { isDateKey } from './dates';

export const BACKUP_APP_ID = 'workout-tracker';
export const BACKUP_VERSION = 1;
export const LAST_BACKUP_KEY = 'lastBackupAt';
export const PROFILE_KEY = 'profile';

export interface BackupFile {
  app: typeof BACKUP_APP_ID;
  version: number;
  exportedAt: string;
  sessions: Session[];
  templates: Template[];
  /** Added after v1 shipped; older backups don't have it. */
  profile?: Profile;
}

export async function createBackup(db: WorkoutDB): Promise<BackupFile> {
  const [sessions, templates, profile] = await Promise.all([
    db.sessions.toArray(),
    db.templates.toArray(),
    db.meta.get(PROFILE_KEY),
  ]);
  return {
    app: BACKUP_APP_ID,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    sessions,
    templates,
    ...(profile ? { profile: profile.value as Profile } : {}),
  };
}

/** Throws with a readable message when the file isn't a backup from this app. */
export function parseBackup(text: string): BackupFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  const d = data as Partial<BackupFile>;
  if (!d || d.app !== BACKUP_APP_ID) throw new Error('This file is not a Workout Tracker backup.');
  if (typeof d.version !== 'number' || d.version > BACKUP_VERSION) {
    throw new Error('This backup was made by a newer version of the app.');
  }
  if (!Array.isArray(d.sessions) || !Array.isArray(d.templates)) throw new Error('The backup is incomplete.');
  for (const s of d.sessions) {
    if (!s || typeof s.date !== 'string' || !isDateKey(s.date) || !s.warmup || !s.workout || !s.cooldown) {
      throw new Error('The backup contains a damaged session.');
    }
  }
  for (const t of d.templates) {
    if (!t || typeof t.name !== 'string' || !t.body) throw new Error('The backup contains a damaged routine.');
  }
  return d as BackupFile;
}

/**
 * Replaces all sessions and routines with the backup's contents, atomically.
 * The profile is replaced when the backup has one (older backups don't).
 */
export async function restoreBackup(db: WorkoutDB, backup: BackupFile): Promise<void> {
  await db.transaction('rw', db.sessions, db.templates, db.meta, async () => {
    await db.sessions.clear();
    await db.templates.clear();
    await db.sessions.bulkPut(backup.sessions);
    await db.templates.bulkPut(backup.templates);
    if (backup.profile && typeof backup.profile === 'object') {
      await db.meta.put({ key: PROFILE_KEY, value: backup.profile });
    }
  });
}
