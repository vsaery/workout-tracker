import { useLiveQuery } from 'dexie-react-hooks';
import { BellRing, Camera, CloudUpload, ShieldCheck, SunMoon } from 'lucide-react';
import { db } from '../../db';
import { go } from '../../hooks';
import { remindersAvailable, useReminderState } from '../../reminders';
import { relativeTime, useDriveState } from '../../driveSync';
import { formatDateShort, toDateKey } from '../../lib/dates';
import { scheduleSummary } from '../../lib/reminders';
import { Header, Item, PAGES, type SettingsPage, useLastBackup } from './common';
import { NotificationsPage } from './NotificationsPage';
import { BackupPage } from './BackupPage';
import { AppPage } from './AppPage';
import { DataPage } from './DataPage';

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
