import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getMeta } from '../db';
import { go, useAutosave, useLibrary, useSessions, useTemplates } from '../hooks';
import { LAST_BACKUP_KEY } from '../lib/backup';
import { bodyHeadline, bodyOf, cloneBody, emptyBody, isBodyEmpty } from '../lib/calc';
import { daysBetween, formatDateLong, formatDateShort, parseDateKey, toDateKey, todayKey } from '../lib/dates';
import { IconChevron } from '../components/icons';
import { SessionEditor } from '../components/SessionEditor';
import { DriveRestoreCard, DriveStatusLine } from '../components/DriveUI';
import { useDriveState } from '../driveSync';
import type { SessionBody } from '../types';

function shiftDay(date: string, delta: number) {
  const d = parseDateKey(date);
  d.setDate(d.getDate() + delta);
  return toDateKey(d);
}

export function SessionScreen({ date }: { date: string }) {
  const today = todayKey();
  const isToday = date === today;
  const sessions = useSessions();
  const templates = useTemplates();
  const library = useLibrary(sessions, templates);

  const [body, setBody] = useState<SessionBody | null>(null);
  const createdAt = useRef<number>(Date.now());

  const { schedule, flush } = useAutosave<{ date: string; body: SessionBody }>(async ({ date: d, body: b }) => {
    if (isBodyEmpty(b)) {
      await db.sessions.delete(d);
    } else {
      await db.sessions.put({ ...b, date: d, createdAt: createdAt.current, updatedAt: Date.now() });
    }
  });

  // Load the session for this date; flush the previous day's pending save first.
  useEffect(() => {
    let cancelled = false;
    setBody(null);
    db.sessions.get(date).then((s) => {
      if (cancelled) return;
      createdAt.current = s?.createdAt ?? Date.now();
      setBody(s ? bodyOf(s) : emptyBody());
    });
    return () => {
      cancelled = true;
      flush();
    };
  }, [date, flush]);

  // Browser storage normally answers in milliseconds; if it hangs, say so instead of "Loading…" forever.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (body) return;
    const t = window.setTimeout(() => setSlow(true), 6000);
    return () => window.clearTimeout(t);
  }, [body]);

  const update = (b: SessionBody) => {
    setBody(b);
    schedule({ date, body: b });
  };

  const lastFileBackup = useLiveQuery(() => getMeta<string>(LAST_BACKUP_KEY), []);
  const drive = useDriveState();
  const sessionCount = sessions?.length ?? 0;
  // Either a backup file or a Google Drive backup counts.
  const lastBackupMs = Math.max(lastFileBackup ? Date.parse(lastFileBackup) : 0, drive?.connected ? drive.lastBackupAt ?? 0 : 0);
  const needsBackup =
    isToday && sessionCount >= 3 && (!lastBackupMs || daysBetween(toDateKey(new Date(lastBackupMs)), today) >= 14);
  const appIsEmpty = sessions !== undefined && templates !== undefined && sessions.length === 0 && templates.length === 0;

  const [saveName, setSaveName] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const saveRoutine = async () => {
    if (!body || !saveName?.trim()) return;
    const now = Date.now();
    await db.templates.add({ name: saveName.trim(), body: cloneBody(body), createdAt: now, updatedAt: now });
    setSaveName(null);
    setSavedMsg(`Saved routine “${saveName.trim()}”.`);
    window.setTimeout(() => setSavedMsg(null), 4000);
  };

  const past = (sessions ?? []).filter((s) => s.date !== date).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  const empty = body ? isBodyEmpty(body) : false;

  return (
    <div className="screen">
      <header className="screen-head day-head">
        <button type="button" className="icon-btn" aria-label="Previous day" onClick={() => go('/day/' + shiftDay(date, -1))}>
          <IconChevron dir="left" />
        </button>
        <div className="day-title">
          <h1>{isToday ? 'Today' : formatDateShort(date)}</h1>
          <span className="muted">{formatDateLong(date)}</span>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Next day"
          disabled={date >= today}
          onClick={() => {
            const next = shiftDay(date, 1);
            go(next === today ? '/' : '/day/' + next);
          }}
        >
          <IconChevron dir="right" />
        </button>
      </header>

      {!isToday && (
        <button type="button" className="link-btn back-today" onClick={() => go('/')}>
          Back to today
        </button>
      )}

      {needsBackup && (
        <div className="banner">
          <span>
            {lastBackupMs ? 'No backup for 2+ weeks.' : 'Your workouts are only on this phone.'}{' '}
            {drive?.connected ? 'Back up to Google Drive.' : 'Turn on Google Drive backup.'}
          </span>
          <button type="button" className="link-btn" onClick={() => go('/settings')}>
            Back up
          </button>
        </div>
      )}

      {isToday && appIsEmpty && <DriveRestoreCard />}

      {body && empty && (templates?.length || past.length) ? (
        <div className="start-card">
          <h2>Start from</h2>
          {templates && templates.length > 0 && (
            <div className="chip-list">
              {templates.map((t) => (
                <button key={t.id} type="button" className="chip-btn" onClick={() => update(cloneBody(t.body, { keepNotes: true }))}>
                  {t.name}
                </button>
              ))}
            </div>
          )}
          {past.length > 0 && (
            <>
              <span className="muted small-label">Repeat a past workout</span>
              <div className="past-list">
                {past.map((s) => (
                  <button key={s.date} type="button" className="past-btn" onClick={() => update(cloneBody(s))}>
                    <span className="past-date">{formatDateShort(s.date)}</span>
                    <span className="past-names">{bodyHeadline(s)}</span>
                  </button>
                ))}
              </div>
            </>
          )}
          <span className="muted small-label">…or add items below.</span>
        </div>
      ) : null}

      {body ? (
        <SessionEditor body={body} onChange={update} library={library} date={date} sessions={sessions} />
      ) : slow ? (
        <div className="start-card" role="alert">
          <h2>Your data is taking too long to load</h2>
          <span className="muted small-label">
            The phone's browser storage isn't responding. Your workouts are still saved. Close the app completely (swipe it
            away from recent apps) and open it again. If that doesn't help, restart the phone.
          </span>
          <button type="button" className="btn" onClick={() => window.location.reload()}>
            Try again
          </button>
        </div>
      ) : (
        <div className="muted center">Loading…</div>
      )}

      {body && !empty && (
        <div className="footer-actions">
          {saveName === null ? (
            <button type="button" className="btn secondary" onClick={() => setSaveName('')}>
              Save as routine
            </button>
          ) : (
            <form
              className="inline-form"
              onSubmit={(e) => {
                e.preventDefault();
                void saveRoutine();
              }}
            >
              <input
                className="text-input"
                autoFocus
                placeholder="Routine name, e.g. Push day"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
              />
              <button type="submit" className="btn" disabled={!saveName.trim()}>
                Save
              </button>
              <button type="button" className="btn secondary" onClick={() => setSaveName(null)}>
                Cancel
              </button>
            </form>
          )}
          <p className="muted small-note" role="status">{savedMsg ?? 'Saved automatically on this phone.'}</p>
          <DriveStatusLine />
        </div>
      )}
    </div>
  );
}
