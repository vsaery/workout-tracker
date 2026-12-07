import type { ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, ChevronDown, ChevronRight } from 'lucide-react';
import { getMeta } from '../../db';
import { go } from '../../hooks';
import { useDriveState } from '../../driveSync';
import { LAST_BACKUP_KEY } from '../../lib/backup';

/** Shared pieces of the Settings pages: page names, list rows, header, message banner. */
export type SettingsPage = 'notifications' | 'backup' | 'app' | 'data';

export const PAGES: Record<SettingsPage, string> = {
  notifications: 'Notifications',
  backup: 'Backup & restore',
  app: 'App',
  data: 'Data & safety',
};

export const isSettingsPage = (s: string): s is SettingsPage => s in PAGES;

export function Item({ icon, title, sub, end, onClick, danger, expanded }: { icon: ReactNode; title: string; sub?: string; end?: ReactNode; onClick?: () => void; danger?: boolean; expanded?: boolean }) {
  const content = (
    <>
      <span className={'ic' + (danger ? ' danger' : '')}>{icon}</span>
      <span className="grow">
        <span className={'li-title' + (danger ? ' danger' : '')}>
          {title}
        </span>
        {sub && (
          <span className="li-sub">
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

export function Header({ title, back, backLabel }: { title: string; back: string; backLabel: string }) {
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

export function Message({ text, onClose }: { text: string | null; onClose: () => void }) {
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
export function useLastBackup(): number {
  const lastFile = useLiveQuery(() => getMeta<string>(LAST_BACKUP_KEY), []);
  const drive = useDriveState();
  return Math.max(lastFile ? Date.parse(lastFile) : 0, drive?.connected ? drive.lastBackupAt ?? 0 : 0);
}
