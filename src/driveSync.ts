import { useSyncExternalStore } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import { flushAllSaves } from './hooks';
import { restoreBackup, type BackupFile } from './lib/backup';
import { todayKey } from './lib/dates';
import { DriveAuthError, DriveClient } from './lib/drive';
import {
  backupToDrive,
  downloadDriveBackup,
  getDriveState,
  listDriveBackups,
  markInSync,
  setDriveState,
  type BackupResult,
  type DriveBackupInfo,
  type DriveState,
} from './lib/driveBackup';
import { cachedToken, forgetToken, isDriveConfigured, requestToken } from './lib/googleAuth';
import { takeSnapshot } from './lib/snapshots';

// ---------- small status store shared by the Drive UI ----------

interface Status {
  busy: boolean;
  error: string | null;
}
let status: Status = { busy: false, error: null };
const listeners = new Set<() => void>();
const setStatus = (s: Partial<Status>) => {
  status = { ...status, ...s };
  listeners.forEach((l) => l());
};

export function useDriveStatus(): Status {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => status,
  );
}

export function useDriveState(): DriveState | undefined {
  return useLiveQuery(() => getDriveState(db), []);
}

export const driveEnabled = isDriveConfigured;

// ---------- actions ----------

/** Token from this hour, else opens Google sign-in. Must start inside a tap handler. */
function token(): Promise<string> {
  const t = cachedToken();
  return t ? Promise.resolve(t) : requestToken();
}

/** One Drive backup at a time: two racing backups would each create the same file. */
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const p = queue.then(fn, fn);
  queue = p.catch(() => {});
  return p;
}

async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
  setStatus({ busy: true, error: null });
  try {
    return await fn();
  } catch (e) {
    if (e instanceof DriveAuthError) forgetToken();
    setStatus({ error: (e as Error).message });
    return undefined;
  } finally {
    setStatus({ busy: false });
  }
}

export interface ConnectOutcome {
  /** A Drive backup with more workouts than this phone: offer to restore it. */
  found?: { backup: BackupFile; info: DriveBackupInfo };
  result?: BackupResult;
}

/** Turns on Drive backup. If Drive already holds more data than the phone, returns it instead of uploading. */
export function connectDrive(): Promise<ConnectOutcome | undefined> {
  const t = token(); // inside the tap
  return run(async () => {
    const client = new DriveClient(await t);
    const email = await client.email();
    const existing = await getDriveState(db);
    await setDriveState(db, { ...existing, connected: true, email });
    const backups = await listDriveBackups(client);
    if (backups.length) {
      const backup = await downloadDriveBackup(client, backups[0].id);
      if (backup.sessions.length > (await db.sessions.count())) return { found: { backup, info: backups[0] } };
    }
    await flushAllSaves();
    return { result: await serial(() => backupToDrive(db, client, { today: todayKey(), force: true })) };
  });
}

export function backupNow(): Promise<BackupResult | undefined> {
  const t = token();
  return run(async () => {
    await flushAllSaves();
    const client = new DriveClient(await t);
    return serial(() => backupToDrive(db, client, { today: todayKey(), force: true }));
  });
}

export function listBackups(): Promise<DriveBackupInfo[] | undefined> {
  const t = token();
  return run(async () => listDriveBackups(new DriveClient(await t)));
}

/** Replaces all data with a Drive backup; the current data is snapshotted first. */
export async function restoreFrom(backup: BackupFile): Promise<boolean> {
  const ok = await run(async () => {
    await flushAllSaves();
    await takeSnapshot(db, 'before-restore', __APP_VERSION__);
    await restoreBackup(db, backup);
    await markInSync(db, backup);
    return true;
  });
  return ok === true;
}

export function downloadBackup(id: string): Promise<BackupFile | undefined> {
  const t = token();
  return run(async () => downloadDriveBackup(new DriveClient(await t), id));
}

export async function disconnectDrive(): Promise<void> {
  forgetToken(true);
  await setDriveState(db, { connected: false });
  setStatus({ error: null });
}

/**
 * Silent background backup: only while a token from this hour exists (no sign-in window).
 * Errors are kept quiet; the status line on Today shows when a backup is overdue.
 */
let autoRunning = false;
export async function autoBackup(): Promise<void> {
  const t = cachedToken();
  if (!t || autoRunning || !navigator.onLine) return;
  const state = await getDriveState(db);
  if (!state?.connected) return;
  autoRunning = true;
  try {
    await flushAllSaves();
    await serial(() => backupToDrive(db, new DriveClient(t), { today: todayKey() }));
  } catch (e) {
    if (e instanceof DriveAuthError) forgetToken();
  } finally {
    autoRunning = false;
  }
}

export function relativeTime(ms: number): string {
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86_400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86_400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}
