import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  BellRing,
  Camera,
  ChevronDown,
  ChevronRight,
  CloudUpload,
  Database,
  Download,
  RefreshCw,
  Ruler,
  Share2,
  ShieldCheck,
  Smartphone,
  SunMoon,
  Trash2,
  Upload,
} from 'lucide-react';
import { db, getMeta, setMeta } from '../db';
import { go } from '../hooks';
import { DriveRows } from '../components/DriveUI';
import { ReminderLog, RemindersRows } from '../components/RemindersUI';
import { remindersAvailable, useReminderState } from '../reminders';
import { Segmented } from '../components/inputs';
import { relativeTime, useDriveState } from '../driveSync';
import { createBackup, LAST_BACKUP_KEY, parseBackup, restoreBackup } from '../lib/backup';
import { formatDateShort, toDateKey, todayKey } from '../lib/dates';
import { scheduleSummary } from '../lib/reminders';
import { getThemePref, setThemePref, type ThemePref } from '../lib/theme';
import { listSnapshots, MAX_SNAPSHOTS, restoreSnapshot, takeSnapshot, type Snapshot } from '../lib/snapshots';

export type SettingsPage = 'notifications' | 'backup' | 'app' | 'data';

const PAGES: Record<SettingsPage, string> = {
  notifications: 'Notifications',
  backup: 'Backup & restore',
  app: 'App',
  data: 'Data & safety',
};

export const isSettingsPage = (s: string): s is SettingsPage => s in PAGES;

const REASON: Record<Snapshot['reason'], string> = {
  'before-update': 'Before update',
  daily: 'Daily',
  'before-restore': 'Before restore',
  manual: 'Manual',
};

const THEME_LABEL: Record<ThemePref, string> = { system: 'Follows your phone', light: 'Always light', dark: 'Always dark' };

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

function Header({ title, back, backLabel }: { title: string; back: string; backLabel: string }) {
  return (
    <header className="top">
      <div className="top-row">
        <button type="button" className="icon-btn" aria-label={backLabel} onClick={() => go(back)}>
          <ArrowLeft size={20} />
        </button>
        <div className="title">
          <span className="h1">{title}</span>
        </div>
      </div>
    </header>
  );
}

function Message({ text, onClose }: { text: string | null; onClose: () => void }) {
  if (!text) return null;
  return (
    <div className="banner" role="status">
      <span>{text}</span>
      <button type="button" className="link-btn" onClick={onClose}>
        OK
      </button>
    </div>
  );
}

/** Time of the newest backup of any kind (file or Drive), 0 if none. */
function useLastBackup(): number {
  const lastFile = useLiveQuery(() => getMeta<string>(LAST_BACKUP_KEY), []);
  const drive = useDriveState();
  return Math.max(lastFile ? Date.parse(lastFile) : 0, drive?.connected ? drive.lastBackupAt ?? 0 : 0);
}

export function SettingsScreen({ page }: { page?: SettingsPage }) {
  if (page === 'notifications' && remindersAvailable()) return <NotificationsPage />;
  if (page === 'backup') return <BackupPage />;
  if (page === 'app') return <AppPage />;
  if (page === 'data') return <DataPage />;
  return <SettingsMenu />;
}

/** The Settings home: a summary card and one row per page, each saying what is set. */
function SettingsMenu() {
  const counts = useLiveQuery(async () => ({ sessions: await db.sessions.count(), templates: await db.templates.count() }), []);
  const drive = useDriveState();
  const reminders = useReminderState();
  const lastAny = useLastBackup();

  const backupSub = drive?.connected
    ? `Google Drive · ${drive.lastBackupAt ? 'backed up ' + relativeTime(drive.lastBackupAt) : 'not backed up yet'}`
    : lastAny
      ? `Drive off · last backup ${formatDateShort(toDateKey(new Date(lastAny)))}`
      : 'Not backed up yet';

  return (
    <div className="screen">
      <Header title="Settings" back="/coach" backLabel="Back to Coach" />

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

      <div className="group">
        {remindersAvailable() && (
          <Item
            icon={<BellRing size={20} />}
            title={PAGES.notifications}
            sub={reminders?.enabled ? `Gym reminders · ${scheduleSummary(reminders)}` : 'Gym reminders off'}
            onClick={() => go('/settings/notifications')}
          />
        )}
        <Item icon={<CloudUpload size={20} />} title={PAGES.backup} sub={backupSub} onClick={() => go('/settings/backup')} />
        <Item icon={<SunMoon size={20} />} title={PAGES.app} sub={`Theme, updates, install · v${__APP_VERSION__}`} onClick={() => go('/settings/app')} />
        <Item icon={<Camera size={20} />} title={PAGES.data} sub="Snapshots, keep my data, delete all" onClick={() => go('/settings/data')} />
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

function NotificationsPage() {
  return (
    <div className="screen">
      <Header title={PAGES.notifications} back="/settings" backLabel="Back to Settings" />
      <div className="group">
        <RemindersRows />
      </div>
      <ReminderLog />
    </div>
  );
}

function BackupPage() {
  const [message, setMessage] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastAny = useLastBackup();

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

  return (
    <div className="screen">
      <Header title={PAGES.backup} back="/settings" backLabel="Back to Settings" />
      <Message text={message} onClose={() => setMessage(null)} />

      <section className="section-block">
        <h2 className="h2">Google Drive</h2>
        <div className="group">
          <DriveRows />
        </div>
        <p className="small-note">Keeps one “latest” file, updated after each change, plus one copy per day for the last 30 days.</p>
      </section>

      <section className="section-block">
        <h2 className="h2">Backup file</h2>
        <div className="group">
          <Item
            icon={<Download size={20} />}
            title="Download backup file"
            sub={lastAny ? `Last backup ${formatDateShort(toDateKey(new Date(lastAny)))}` : undefined}
            onClick={download}
          />
          {canShareFiles && <Item icon={<Share2 size={20} />} title="Share backup file…" sub="e.g. to Drive, email or WhatsApp" onClick={share} />}
          <Item icon={<Upload size={20} />} title="Restore from file" sub="Replaces everything in the app" onClick={() => fileRef.current?.click()} />
        </div>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => void onImport(e.target.files?.[0])} />
      </section>
    </div>
  );
}

function AppPage() {
  const [theme, setTheme] = useState<ThemePref>(getThemePref);
  const [updateStatus, setUpdateStatus] = useState<string | null>(null);
  const [openInstall, setOpenInstall] = useState(false);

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

  return (
    <div className="screen">
      <Header title={PAGES.app} back="/settings" backLabel="Back to Settings" />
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
              {THEME_LABEL[theme]}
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
    </div>
  );
}

function DataPage() {
  const [message, setMessage] = useState<string | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [snapVersion, setSnapVersion] = useState(0);
  const [snapshots, setSnapshots] = useState<Awaited<ReturnType<typeof listSnapshots>> | null>(null);

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
  }, []);
  useEffect(() => {
    listSnapshots().then(setSnapshots).catch(() => setSnapshots([]));
  }, [snapVersion]);

  const requestPersist = async () => {
    if (persisted) {
      setMessage('The browser is already keeping your data. This is turned off only by clearing Chrome’s data for the app.');
      return;
    }
    const ok = await navigator.storage?.persist?.();
    setPersisted(!!ok);
    if (!ok) setMessage('Chrome said no for now. It usually agrees once the app is installed and used regularly.');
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

  return (
    <div className="screen">
      <Header title={PAGES.data} back="/settings" backLabel="Back to Settings" />
      <Message text={message} onClose={() => setMessage(null)} />

      <div className="group">
        <button type="button" className="gi" role="switch" aria-checked={!!persisted} onClick={requestPersist}>
          <span className="ic">
            <Database size={20} />
          </span>
          <span className="grow">
            <span className="li-title" style={{ display: 'block' }}>
              Keep my data
            </span>
            <span className="li-sub wrap" style={{ display: 'block' }}>
              Stop the browser clearing storage when space is low
            </span>
          </span>
          <span className={'toggle' + (persisted ? ' on' : '')} aria-hidden="true" />
        </button>
      </div>

      <section className="section-block">
        <h2 className="h2">Safety snapshots</h2>
        <div className="group">
          <Item icon={<Camera size={20} />} title="Snapshot now" sub={`Daily + before updates · newest ${MAX_SNAPSHOTS} kept`} onClick={snapshotNow} end={<span />} />
          {snapshots && snapshots.length > 0 ? (
            snapshots.map((s) => (
              <div key={s.id} className="gi">
                <span className="grow">
                  <span className="li-title" style={{ display: 'block' }}>
                    {new Date(s.createdAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </span>
                  <span className="li-sub" style={{ display: 'block' }}>
                    {REASON[s.reason]} · {s.sessions} workouts · v{s.appVersion}
                  </span>
                </span>
                <button type="button" className="link-btn" onClick={() => restoreSnap(s.id!, s.createdAt)}>
                  Restore
                </button>
              </div>
            ))
          ) : (
            <div className="gi-body">
              <p className="small-note">No snapshots yet. One is taken each day you open the app.</p>
            </div>
          )}
        </div>
        <p className="small-note">Copies of all your data kept on this phone. Restoring one saves the current data as a snapshot first.</p>
      </section>

      <div className="group">
        <Item icon={<Trash2 size={20} />} title="Delete all data" danger onClick={deleteAll} end={<span />} />
      </div>
    </div>
  );
}
