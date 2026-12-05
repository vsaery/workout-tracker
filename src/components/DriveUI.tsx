import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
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
import { go } from '../hooks';
import { createBackup, type BackupFile } from '../lib/backup';
import { formatDateShort, toDateKey } from '../lib/dates';
import { fingerprint, type DriveBackupInfo } from '../lib/driveBackup';
import { preloadGoogle } from '../lib/googleAuth';

/** Fingerprint of the current data; changes whenever anything is edited. */
function useDataFingerprint(): string | undefined {
  return useLiveQuery(async () => fingerprint(await createBackup(db)), []);
}

const describe = (b: BackupFile) =>
  `${b.sessions.length} workout${b.sessions.length === 1 ? '' : 's'} and ${b.templates.length} routine${
    b.templates.length === 1 ? '' : 's'
  }, saved ${formatDateShort(toDateKey(new Date(b.exportedAt)))}`;

async function confirmAndRestore(backup: BackupFile): Promise<boolean> {
  const ok = window.confirm(
    `Restore ${describe(backup)}?\n\nThis replaces what's on this phone. The current data is kept as a snapshot first.`,
  );
  return ok && (await restoreFrom(backup));
}

/** App-level: backs up silently a little after changes, every few minutes, and when the app is hidden. */
export function DriveAutoBackup() {
  const state = useDriveState();
  const fp = useDataFingerprint();
  const on = driveEnabled() && !!state?.connected;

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

/** One line under the day's log: Drive backup state, with a one-tap backup when needed. */
export function DriveStatusLine() {
  const state = useDriveState();
  const fp = useDataFingerprint();
  const { busy, error } = useDriveStatus();
  if (!driveEnabled()) return null;
  if (!state?.connected) {
    return (
      <p className="small-note drive-line">
        <span className="muted">Only on this phone.</span>{' '}
        <button type="button" className="link-btn" onClick={() => go('/settings')}>
          Turn on Google Drive backup
        </button>
      </p>
    );
  }
  const synced = fp !== undefined && fp === state.fingerprint;
  return (
    <div className="drive-line small-note">
      {synced ? (
        <span className="muted">☁ Backed up to Google Drive{state.lastBackupAt ? ` · ${relativeTime(state.lastBackupAt)}` : ''}</span>
      ) : (
        <>
          <span className="muted">☁ Changes not in Google Drive yet</span>
          <button type="button" className="link-btn" disabled={busy} onClick={() => void backupNow()}>
            {busy ? 'Backing up…' : 'Back up now'}
          </button>
        </>
      )}
      {error && <span className="error">{error}</span>}
    </div>
  );
}

function BackupPicker({ onDone }: { onDone: () => void }) {
  const [list, setList] = useState<DriveBackupInfo[] | null>(null);
  const { busy } = useDriveStatus();
  return (
    <div className="snapshot-list">
      {list === null ? (
        <button type="button" className="btn secondary" disabled={busy} onClick={() => void listBackups().then((l) => setList(l ?? null))}>
          Show backups in Google Drive
        </button>
      ) : list.length === 0 ? (
        <p className="muted">No backups found in your Google Drive yet.</p>
      ) : (
        list.map((b) => (
          <div key={b.id} className="snapshot-row">
            <span>
              {b.label}
              <span className="muted"> · saved {new Date(b.modifiedTime).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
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
        ))
      )}
    </div>
  );
}

/** Settings card: connect, back up now, restore, disconnect. */
export function DriveCard() {
  const state = useDriveState();
  const { busy, error } = useDriveStatus();
  const [note, setNote] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  if (!driveEnabled()) return null;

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

  return (
    <section className="card settings-card">
      <h2>Google Drive backup</h2>
      {!state?.connected ? (
        <>
          <p className="muted">
            Keeps a copy of everything in your own Google Drive (folder “Workout Tracker backups”), so clearing Chrome or
            changing phones loses nothing. The app can only see the files it creates.
          </p>
          <button type="button" className="btn" disabled={busy} onClick={() => void connect()}>
            {busy ? 'Connecting…' : 'Turn on Google Drive backup'}
          </button>
        </>
      ) : (
        <>
          <p>
            {state.email ? `Backing up to ${state.email}` : 'Backing up to your Google Drive'}
            <br />
            <span className="muted">Last backup: {state.lastBackupAt ? relativeTime(state.lastBackupAt) : 'not yet'}</span>
          </p>
          <p className="muted">
            Backs up automatically while you're signed in. Google signs you out after about an hour; then tap{' '}
            <b>Back up now</b> on the Today screen. Keeps a “Latest” file plus a daily copy for 30 days.
          </p>
          <div className="btn-row">
            <button type="button" className="btn" disabled={busy} onClick={() => void backupNow().then((r) => r && setNote(r === 'empty' ? 'Nothing to back up yet.' : 'Backed up.'))}>
              {busy ? 'Working…' : 'Back up now'}
            </button>
            <button type="button" className="btn secondary" disabled={busy} onClick={() => setPicking(!picking)}>
              Restore…
            </button>
          </div>
          {picking && <BackupPicker onDone={() => { setPicking(false); setNote('Restored from Google Drive.'); }} />}
          <button
            type="button"
            className="link-btn align-start"
            onClick={() => {
              if (window.confirm('Turn off Google Drive backup? Files already in your Drive are kept.')) void disconnectDrive();
            }}
          >
            Turn off
          </button>
        </>
      )}
      {note && <p className="small-note" role="status">{note}</p>}
      {error && <p className="small-note error">{error}</p>}
    </section>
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
    <div className="start-card">
      <h2>Used this app before?</h2>
      <span className="muted small-label">Bring back your workouts from your Google Drive backup.</span>
      <button type="button" className="btn" disabled={busy} onClick={() => void restore()}>
        {busy ? 'Looking in Google Drive…' : 'Restore from Google Drive'}
      </button>
      {none && <span className="muted small-label">No backup with workouts found in that Google account. Drive backup is now on.</span>}
      {error && <span className="error small-label">{error}</span>}
    </div>
  );
}
