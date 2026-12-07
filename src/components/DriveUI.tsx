import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Cloud, CloudOff, HardDriveUpload } from 'lucide-react';
import { db } from '../db';
import {
  autoBackup,
  backupNow,
  connectDrive,
  disconnectDrive,
  downloadBackup,
  driveEnabled,
  listBackups,
  relativeTime,
  restoreFrom,
  useDriveState,
  useDriveStatus,
} from '../driveSync';
import { useData } from '../data';
import { go } from '../hooks';
import { PROFILE_KEY, type BackupFile } from '../lib/backup';
import { formatDateShort, toDateKey } from '../lib/dates';
import { fingerprint, type DriveBackupInfo } from '../lib/driveBackup';
import { preloadGoogle } from '../lib/googleAuth';
import type { Profile } from '../types';

/**
 * Fingerprint of the current data (same as a backup file's); changes whenever anything is edited.
 * Only worked out while Drive is connected, from the app's shared data, a second after the last change
 * (it hashes everything, so it shouldn't run on every tap).
 */
function useDataFingerprint(on: boolean): string | undefined {
  const { sessions, templates } = useData();
  // Wrapped so "no profile yet" ({ value: undefined }) differs from "still loading" (undefined).
  const profile = useLiveQuery(async () => ({ value: (await db.meta.get(PROFILE_KEY))?.value as Profile | undefined }), []);
  const [fp, setFp] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!on || !sessions || !templates || !profile) {
      setFp(undefined);
      return;
    }
    const t = window.setTimeout(() => setFp(fingerprint({ sessions, templates, profile: profile.value })), 1000);
    return () => window.clearTimeout(t);
  }, [on, sessions, templates, profile]);
  return fp;
}

const describe = (b: BackupFile) =>
  `${b.sessions.length} workout${b.sessions.length === 1 ? '' : 's'} and ${b.templates.length} routine${
    b.templates.length === 1 ? '' : 's'
  }, saved ${formatDateShort(toDateKey(new Date(b.exportedAt)))}`;

async function confirmAndRestore(backup: BackupFile): Promise<boolean> {
  const ok = window.confirm(`Restore ${describe(backup)}?\n\nThis replaces what's on this phone. The current data is kept as a snapshot first.`);
  return ok && (await restoreFrom(backup));
}

/** App-level: backs up silently a little after changes, every few minutes, and when the app is hidden. */
export function DriveAutoBackup() {
  const state = useDriveState();
  const on = driveEnabled() && !!state?.connected;
  const fp = useDataFingerprint(on);

  useEffect(() => {
    if (!on) return;
    if (navigator.onLine) preloadGoogle().catch(() => {});
    const timer = window.setInterval(() => void autoBackup(), 3 * 60 * 1000);
    const onHide = () => {
      if (document.visibilityState === 'hidden') void autoBackup();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [on]);

  useEffect(() => {
    if (!on || !fp || fp === state?.fingerprint) return;
    const t = window.setTimeout(() => void autoBackup(), 30_000);
    return () => window.clearTimeout(t);
  }, [on, fp, state?.fingerprint]);

  return null;
}

/** One row under the day's log: backup state, with a one-tap backup when needed. */
export function DriveStatusLine() {
  const state = useDriveState();
  const { busy, error } = useDriveStatus();
  const connected = driveEnabled() && !!state?.connected;
  const fp = useDataFingerprint(connected);
  const synced = connected && fp !== undefined && fp === state?.fingerprint;
  return (
    <div className="card flat">
      <div className="li" style={{ minHeight: 52 }}>
        {synced ? <Cloud size={20} className="muted" /> : <CloudOff size={20} className="muted" />}
        <span className="grow li-sub wrap">
          {synced
            ? `Backed up to Google Drive${state?.lastBackupAt ? ` · ${relativeTime(state.lastBackupAt)}` : ''}`
            : connected
              ? 'Changes not in Google Drive yet'
              : 'Saved on this phone only'}
          {error && (
            <span className="error" style={{ display: 'block' }}>
              {error}
            </span>
          )}
        </span>
        {!synced &&
          (connected ? (
            <button type="button" className="btn-ghost" disabled={busy} onClick={() => void backupNow()}>
              {busy ? 'Backing up…' : 'Back up now'}
            </button>
          ) : (
            <button type="button" className="btn-ghost" onClick={() => go('/settings/backup')}>
              Back up
            </button>
          ))}
      </div>
    </div>
  );
}

function BackupPicker({ onDone }: { onDone: () => void }) {
  const [list, setList] = useState<DriveBackupInfo[] | null>(null);
  const { busy } = useDriveStatus();
  if (list === null)
    return (
      <button type="button" className="btn quiet compact" disabled={busy} onClick={() => void listBackups().then((l) => setList(l ?? null))}>
        Show backups in Google Drive
      </button>
    );
  if (list.length === 0) return <p className="small-note">No backups found in your Google Drive yet.</p>;
  return (
    <div>
      {list.map((b) => (
        <div key={b.id} className="snapshot-row">
          <span className="grow">
            {b.label}
            <span className="muted">
              {' '}
              · saved {new Date(b.modifiedTime).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
            </span>
          </span>
          <button
            type="button"
            className="link-btn"
            disabled={busy}
            onClick={async () => {
              const backup = await downloadBackup(b.id);
              if (backup && (await confirmAndRestore(backup))) onDone();
            }}
          >
            Restore
          </button>
        </div>
      ))}
    </div>
  );
}

/** Settings rows (inside a .group): on/off switch, then backup and restore when connected. */
export function DriveRows() {
  const state = useDriveState();
  const { busy, error } = useDriveStatus();
  const [note, setNote] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  if (!driveEnabled()) return null;
  const connected = !!state?.connected;

  const connect = async () => {
    setNote(null);
    const out = await connectDrive();
    if (!out) return;
    if (out.found) {
      if (await confirmAndRestore(out.found.backup)) setNote('Restored from Google Drive. Backup is on.');
      else setNote('Backup is on. Your next backup replaces the "Latest" file in Drive; older daily copies are kept.');
    } else {
      setNote(out.result === 'empty' ? 'Backup is on. It starts once you log something.' : 'Backup is on. Your data is in Google Drive.');
    }
  };

  const toggle = () => {
    if (busy) return;
    if (!connected) void connect();
    else if (window.confirm('Turn off Google Drive backup? Files already in your Drive are kept.')) void disconnectDrive();
  };

  return (
    <>
      <button type="button" className="gi" role="switch" aria-checked={connected} onClick={toggle}>
        <span className="ic">
          <HardDriveUpload size={20} />
        </span>
        <span className="grow">
          <span className="li-title" style={{ display: 'block' }}>
            Google Drive backup
          </span>
          <span className="li-sub" style={{ display: 'block' }}>
            {busy && !connected
              ? 'Connecting…'
              : connected
                ? `${state?.email ?? 'Your Drive'} · ${state?.lastBackupAt ? relativeTime(state.lastBackupAt) : 'not yet'}`
                : 'Folder “Workout Tracker backups”'}
          </span>
        </span>
        <span className={'toggle' + (connected ? ' on' : '')} aria-hidden="true" />
      </button>
      {(connected || note || error) && (
        <div className="gi-body">
          {connected && (
            <>
              <p className="small-note">
                Backs up automatically while you're signed in. Google signs you out after about an hour; then tap <b>Back up now</b>. Keeps a “Latest” file
                plus a daily copy for 30 days. The app only sees files it creates.
              </p>
              <div className="btn-row">
                <button type="button" className="btn compact" disabled={busy} onClick={() => void backupNow().then((r) => r && setNote(r === 'empty' ? 'Nothing to back up yet.' : 'Backed up.'))}>
                  {busy ? 'Working…' : 'Back up now'}
                </button>
                <button type="button" className="btn compact secondary" disabled={busy} onClick={() => setPicking(!picking)}>
                  Restore…
                </button>
              </div>
              {picking && (
                <BackupPicker
                  onDone={() => {
                    setPicking(false);
                    setNote('Restored from Google Drive.');
                  }}
                />
              )}
            </>
          )}
          {note && (
            <p className="small-note" role="status">
              {note}
            </p>
          )}
          {error && <p className="error">{error}</p>}
        </div>
      )}
    </>
  );
}

/** Shown on an empty app (fresh install or cleared Chrome): bring the data back from Drive. */
export function DriveRestoreCard() {
  const { busy, error } = useDriveStatus();
  const [none, setNone] = useState(false);
  if (!driveEnabled()) return null;
  const restore = async () => {
    const out = await connectDrive();
    if (!out) return;
    if (out.found) await confirmAndRestore(out.found.backup);
    else setNone(true);
  };
  return (
    <article className="card">
      <div className="row">
        <span className="ic accent">
          <Cloud size={20} />
        </span>
        <div className="grow">
          <div className="li-title">Used this app before?</div>
          <div className="li-sub wrap">Bring back your workouts from your Google Drive backup.</div>
        </div>
      </div>
      <button type="button" className="btn" disabled={busy} onClick={() => void restore()}>
        {busy ? 'Looking in Google Drive…' : 'Restore from Google Drive'}
      </button>
      {none && <span className="small-note">No backup with workouts found in that Google account. Drive backup is now on.</span>}
      {error && <span className="error">{error}</span>}
    </article>
  );
}
