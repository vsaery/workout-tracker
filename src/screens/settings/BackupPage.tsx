import { useRef, useState } from 'react';
import { Download, Share2, Upload } from 'lucide-react';
import { db, setMeta } from '../../db';
import { DriveRows } from '../../components/DriveUI';
import { createBackup, LAST_BACKUP_KEY, parseBackup, restoreBackup } from '../../lib/backup';
import { formatDateShort, toDateKey, todayKey } from '../../lib/dates';
import { Header, Item, Message, PAGES, useLastBackup } from './common';

export function BackupPage() {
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
