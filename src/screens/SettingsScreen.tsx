import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, Camera, ChevronDown, ChevronRight, Database, Download, RefreshCw, Ruler, Share2, ShieldCheck, Smartphone, SunMoon, Trash2, Upload } from 'lucide-react';
import { db, getMeta, setMeta } from '../db';
import { go } from '../hooks';
import { DriveRows } from '../components/DriveUI';
import { RemindersRows } from '../components/RemindersUI';
import { remindersAvailable } from '../reminders';
import { Segmented } from '../components/inputs';
import { useDriveState } from '../driveSync';
import { createBackup, LAST_BACKUP_KEY, parseBackup, restoreBackup } from '../lib/backup';
import { formatDateShort, toDateKey, todayKey } from '../lib/dates';
import { getThemePref, setThemePref, type ThemePref } from '../lib/theme';
import { listSnapshots, MAX_SNAPSHOTS, restoreSnapshot, takeSnapshot, type Snapshot } from '../lib/snapshots';

const REASON: Record<Snapshot['reason'], string> = {
  'before-update': 'Before update',
  daily: 'Daily',
  'before-restore': 'Before restore',
  manual: 'Manual',
};

function Item({ icon, title, sub, end, onClick, danger, expanded }: { icon: ReactNode; title: string; sub?: string; end?: ReactNode; onClick?: () => void; danger?: boolean; expanded?: boolean }) {
  const content = (
    <>
      <span className={'ic' + (danger ? ' danger' : '')}>{icon}</span>
      <span className="grow">
        <span className={'li-title' + (danger ? ' danger' : '')} style={{ display: 'block' }}>
          {title}
        </span>
        {sub && (
          <span className="li-sub" style={{ display: 'block' }}>
            {sub}
          </span>
        )}
      </span>
      {end ?? (onClick && expanded === undefined && <ChevronRight size={18} className="muted" />)}
      {expanded !== undefined && <ChevronDown size={18} className="muted" style={{ transform: expanded ? 'rotate(180deg)' : undefined }} />}
    </>
  );
  return onClick ? (
    <button type="button" className="gi" onClick={onClick} aria-expanded={expanded}>
      {content}
    </button>
  ) : (
    <div className="gi">{content}</div>
  );
}

export function SettingsScreen() {
  const lastBackup = useLiveQuery(() => getMeta<string>(LAST_BACKUP_KEY), []);
  const counts = useLiveQuery(async () => ({ sessions: await db.sessions.count(), templates: await db.templates.count() }), []);
  const drive = useDriveState();
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [openSnaps, setOpenSnaps] = useState(false);
  const [openInstall, setOpenInstall] = useState(false);
  const [theme, setTheme] = useState<ThemePref>(getThemePref);
  const [updateStatus, setUpdateStatus] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
  }, []);

  const backupFile = async () => {
    const data = await createBackup(db);
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    return new File([blob], `workout-backup-${todayKey()}.json`, { type: 'application/json' });
  };

  const markBackedUp = () => setMeta(LAST_BACKUP_KEY, new Date().toISOString());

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
    if (persisted) {
      setMessage('The browser is already keeping your data. This is turned off only by clearing Chrome’s data for the app.');
      return;
    }
    const ok = await navigator.storage?.persist?.();
    setPersisted(!!ok);
    if (!ok) setMessage('Chrome said no for now. It usually agrees once the app is installed and used regularly.');
  };

  const [snapVersion, setSnapVersion] = useState(0);
  const [snapshots, setSnapshots] = useState<Awaited<ReturnType<typeof listSnapshots>> | null>(null);
  useEffect(() => {
    listSnapshots().then(setSnapshots).catch(() => setSnapshots([]));
  }, [snapVersion]);

  const checkForUpdate = async () => {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (!reg) {
      setUpdateStatus('Works once installed');
      return;
    }
    setUpdateStatus('Checking…');
    try {
      await reg.update();
      setUpdateStatus(reg.waiting || reg.installing ? 'Downloading…' : 'Up to date');
    } catch {
      setUpdateStatus('Offline?');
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
    if (!window.confirm('This cannot be undone unless you have a backup. Delete everything?')) return;
    await db.transaction('rw', db.sessions, db.templates, async () => {
      await db.sessions.clear();
      await db.templates.clear();
    });
    setMessage('All data deleted.');
  };

  const lastAny = Math.max(lastBackup ? Date.parse(lastBackup) : 0, drive?.connected ? drive.lastBackupAt ?? 0 : 0);

  return (
    <div className="screen">
      <header className="top">
        <div className="top-row">
          <button type="button" className="icon-btn" aria-label="Back to Coach" onClick={() => go('/coach')}>
            <ArrowLeft size={20} />
          </button>
          <div className="title">
            <span className="h1">Settings</span>
          </div>
        </div>
      </header>

      {message && (
        <div className="banner" role="status">
          <span>{message}</span>
          <button type="button" className="link-btn" onClick={() => setMessage(null)}>
            OK
          </button>
        </div>
      )}

      <article className="card">
        <div className="row">
          <span className="ic accent" style={{ width: 40, height: 40, borderRadius: 12 }}>
            <ShieldCheck size={20} />
          </span>
          <div className="grow">
            <div className="li-title">Your data</div>
            <div className="li-sub">
              {counts ? `${counts.sessions} workouts · ${counts.templates} routines` : ''} · last backup{' '}
              {lastAny ? formatDateShort(toDateKey(new Date(lastAny))) : 'never'}
            </div>
          </div>
        </div>
      </article>

      {remindersAvailable() && (
        <section className="section-block">
          <h2 className="h2">Reminders</h2>
          <div className="group">
            <RemindersRows />
          </div>
        </section>
      )}

      <section className="section-block">
        <h2 className="h2">Backup</h2>
        <div className="group">
          <DriveRows />
          <Item icon={<Download size={20} />} title="Download backup file" onClick={download} />
          {canShareFiles && <Item icon={<Share2 size={20} />} title="Share backup file…" sub="e.g. to Drive, email or WhatsApp" onClick={share} />}
          <Item icon={<Upload size={20} />} title="Restore from file" onClick={() => fileRef.current?.click()} />
          <button type="button" className="gi" role="switch" aria-checked={!!persisted} onClick={requestPersist}>
            <span className="ic">
              <Database size={20} />
            </span>
            <span className="grow">
              <span className="li-title" style={{ display: 'block' }}>
                Keep my data
              </span>
              <span className="li-sub" style={{ display: 'block' }}>
                Stop the browser clearing storage when space is low
              </span>
            </span>
            <span className={'toggle' + (persisted ? ' on' : '')} aria-hidden="true" />
          </button>
        </div>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => void onImport(e.target.files?.[0])} />
      </section>

      <section className="section-block">
        <h2 className="h2">App</h2>
        <div className="group">
          <div className="gi theme-row">
            <span className="ic">
              <SunMoon size={20} />
            </span>
            <div className="grow">
              <span className="li-title" style={{ display: 'block' }}>
                Theme
              </span>
              <span className="li-sub" style={{ display: 'block' }}>
                {theme === 'system' ? 'Follows your phone' : theme === 'light' ? 'Always light' : 'Always dark'}
              </span>
              <Segmented<ThemePref>
                value={theme}
                onChange={(t) => {
                  setTheme(t);
                  setThemePref(t);
                }}
                options={[
                  { value: 'system', label: 'System' },
                  { value: 'light', label: 'Light' },
                  { value: 'dark', label: 'Dark' },
                ]}
              />
            </div>
          </div>
          <Item icon={<Ruler size={20} />} title="Units" end={<span className="status">kg · km/h</span>} />
          <Item
            icon={<RefreshCw size={20} />}
            title="Updates"
            sub={`v${__APP_VERSION__} · tap to check`}
            onClick={checkForUpdate}
            end={updateStatus ? <span className={'status' + (updateStatus === 'Up to date' ? ' ok' : '')}>{updateStatus}</span> : undefined}
          />
          <Item icon={<Camera size={20} />} title="Safety snapshots" sub={`Daily + before updates · newest ${MAX_SNAPSHOTS} kept`} onClick={() => setOpenSnaps(!openSnaps)} expanded={openSnaps} />
          {openSnaps && (
            <div className="gi-body">
              <p className="small-note">Copies of all your data kept on this phone. Restoring one saves the current data as a snapshot first.</p>
              <button type="button" className="btn quiet compact" onClick={snapshotNow}>
                Snapshot now
              </button>
              {snapshots && snapshots.length > 0 && (
                <div>
                  {snapshots.map((s) => (
                    <div key={s.id} className="snapshot-row">
                      <span className="grow">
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
            </div>
          )}
          <Item icon={<Smartphone size={20} />} title="Install on your phone" onClick={() => setOpenInstall(!openInstall)} expanded={openInstall} />
          {openInstall && (
            <div className="gi-body">
              <p className="small-note">
                In Chrome, open the ⋮ menu and choose <b>Install app</b> (or <b>Add to Home screen</b>). It then opens full-screen and works offline. Updates
                download in the background; tap <b>Update</b> on the banner when it appears.
              </p>
            </div>
          )}
        </div>
      </section>

      <div className="group">
        <Item icon={<Trash2 size={20} />} title="Delete all data" danger onClick={deleteAll} end={<span />} />
      </div>

      <p className="small-note center">
        Workout Tracker v{__APP_VERSION__} ·{' '}
        <a href="./privacy.html" target="_blank" rel="noreferrer">
          Privacy policy
        </a>
      </p>
    </div>
  );
}
