import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getMeta, setMeta } from '../db';
import { go } from '../hooks';
import { DriveCard } from '../components/DriveUI';
import { createBackup, LAST_BACKUP_KEY, parseBackup, restoreBackup } from '../lib/backup';
import { formatDateShort, toDateKey, todayKey } from '../lib/dates';
import { listSnapshots, MAX_SNAPSHOTS, restoreSnapshot, takeSnapshot, type Snapshot } from '../lib/snapshots';

const REASON: Record<Snapshot['reason'], string> = {
  'before-update': 'Before update',
  daily: 'Daily',
  'before-restore': 'Before restore',
  manual: 'Manual',
};

export function SettingsScreen() {
  const lastBackup = useLiveQuery(() => getMeta<string>(LAST_BACKUP_KEY), []);
  const counts = useLiveQuery(async () => ({ sessions: await db.sessions.count(), templates: await db.templates.count() }), []);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
  }, []);

  const backupFile = async () => {
    const data = await createBackup(db);
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    return new File([blob], `workout-backup-${todayKey()}.json`, { type: 'application/json' });
  };

  const markBackedUp = async () => {
    await setMeta(LAST_BACKUP_KEY, new Date().toISOString());
  };

  const download = async () => {
    const file = await backupFile();
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    await markBackedUp();
    setMessage(`Saved ${file.name} to your Downloads.`);
  };

  const canShareFiles = typeof navigator.canShare === 'function';
  const share = async () => {
    const file = await backupFile();
    if (!navigator.canShare?.({ files: [file] })) {
      setMessage('Sharing files is not supported here. Use Download instead.');
      return;
    }
    try {
      await navigator.share({ files: [file], title: 'Workout backup' });
      await markBackedUp();
      setMessage('Backup shared.');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMessage('Could not share the backup.');
    }
  };

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const backup = parseBackup(await file.text());
      const ok = window.confirm(
        `Restore ${backup.sessions.length} workouts and ${backup.templates.length} routines from ${formatDateShort(
          toDateKey(new Date(backup.exportedAt)),
        )}?\n\nThis REPLACES everything currently in the app.`,
      );
      if (!ok) return;
      await restoreBackup(db, backup);
      setMessage(`Restored ${backup.sessions.length} workouts and ${backup.templates.length} routines.`);
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const requestPersist = async () => {
    const ok = await navigator.storage?.persist?.();
    setPersisted(!!ok);
  };

  const [snapVersion, setSnapVersion] = useState(0);
  const [snapshots, setSnapshots] = useState<Awaited<ReturnType<typeof listSnapshots>> | null>(null);
  useEffect(() => {
    listSnapshots().then(setSnapshots).catch(() => setSnapshots([]));
  }, [snapVersion]);

  const checkForUpdate = async () => {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (!reg) {
      setMessage('Updates work once the app is installed from its web address.');
      return;
    }
    try {
      await reg.update();
      setMessage(reg.waiting || reg.installing ? 'A new version is downloading; an Update banner will appear.' : `You're on the latest version (v${__APP_VERSION__}).`);
    } catch {
      setMessage("Couldn't check for updates. Are you offline?");
    }
  };

  const snapshotNow = async () => {
    const snap = await takeSnapshot(db, 'manual', __APP_VERSION__);
    setMessage(snap ? 'Snapshot saved.' : 'Nothing to snapshot yet.');
    setSnapVersion((v) => v + 1);
  };

  const restoreSnap = async (id: number, createdAt: number) => {
    const when = new Date(createdAt).toLocaleString();
    if (!window.confirm(`Restore your data to how it was on ${when}?\n\nYour current data is saved as a snapshot first, so you can undo this.`)) return;
    try {
      await restoreSnapshot(db, id, __APP_VERSION__);
      setMessage(`Restored the snapshot from ${when}.`);
    } catch (e) {
      setMessage((e as Error).message);
    }
    setSnapVersion((v) => v + 1);
  };

  const deleteAll = async () => {
    if (!window.confirm('Delete ALL workouts and routines from this phone?')) return;
    if (!window.confirm('This cannot be undone unless you have a backup file. Delete everything?')) return;
    await db.transaction('rw', db.sessions, db.templates, async () => {
      await db.sessions.clear();
      await db.templates.clear();
    });
    setMessage('All data deleted.');
  };

  return (
    <div className="screen">
      <header className="screen-head">
        <button type="button" className="link-btn" onClick={() => go('/coach')}>
          ‹ Coach
        </button>
      </header>
      <h1 className="page-title">Settings</h1>

      {message && (
        <div className="banner" role="status">
          <span>{message}</span>
          <button type="button" className="link-btn" onClick={() => setMessage(null)}>
            OK
          </button>
        </div>
      )}

      <DriveCard />

      <section className="card settings-card">
        <h2>Backup file</h2>
        <p className="muted">
          Your data lives only on this phone. Save a backup file regularly (e.g. to Google Drive) so you can restore it if you
          clear browser data or change phones.
        </p>
        <p>
          {counts ? `${counts.sessions} workouts · ${counts.templates} routines` : ''}
          <br />
          <span className="muted">Last backup: {lastBackup ? formatDateShort(toDateKey(new Date(lastBackup))) : 'never'}</span>
        </p>
        <div className="btn-row">
          <button type="button" className="btn" onClick={download}>
            Download backup
          </button>
          {canShareFiles && (
            <button type="button" className="btn secondary" onClick={share}>
              Share…
            </button>
          )}
        </div>
        <button type="button" className="btn secondary full" onClick={() => fileRef.current?.click()}>
          Restore from backup file
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => void onImport(e.target.files?.[0])}
        />
      </section>

      {persisted === false && (
        <section className="card settings-card">
          <h2>Storage</h2>
          <p className="muted">The browser may clear app data when the phone is low on space. Ask it to keep your data.</p>
          <button type="button" className="btn secondary" onClick={requestPersist}>
            Keep my data
          </button>
        </section>
      )}

      <section className="card settings-card">
        <h2>Install on your phone</h2>
        <p className="muted">
          In Chrome, open the ⋮ menu and choose <b>Add to Home screen</b> (or <b>Install app</b>). It then opens full-screen and
          works offline.
        </p>
        <p className="muted">Units: kg · km/h</p>
      </section>

      <section className="card settings-card">
        <h2>Updates & safety snapshots</h2>
        <p className="muted">
          Updates download in the background; tap <b>Update</b> on the banner when it appears. Your workouts are kept. Before
          each update, and once a day, the app saves a snapshot of your data on this phone (newest {MAX_SNAPSHOTS} kept).
        </p>
        <div className="btn-row">
          <button type="button" className="btn secondary" onClick={checkForUpdate}>
            Check for updates
          </button>
          <button type="button" className="btn secondary" onClick={snapshotNow}>
            Snapshot now
          </button>
        </div>
        {snapshots && snapshots.length > 0 && (
          <div className="snapshot-list">
            {snapshots.map((s) => (
              <div key={s.id} className="snapshot-row">
                <span>
                  {new Date(s.createdAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  <span className="muted">
                    {' '}
                    · {REASON[s.reason]} · {s.sessions} workouts · v{s.appVersion}
                  </span>
                </span>
                <button type="button" className="link-btn" onClick={() => restoreSnap(s.id!, s.createdAt)}>
                  Restore
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card settings-card">
        <h2>Danger zone</h2>
        <button type="button" className="btn danger-outline" onClick={deleteAll}>
          Delete all data
        </button>
      </section>

      <p className="muted center small-note">
        Workout Tracker v{__APP_VERSION__} ·{' '}
        <a href="./privacy.html" target="_blank" rel="noreferrer">
          Privacy policy
        </a>
      </p>
    </div>
  );
}
