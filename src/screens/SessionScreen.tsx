import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Activity, ArrowRight, BookmarkPlus, CalendarClock, ChevronLeft, ChevronRight, Copy, Dumbbell, Ellipsis, Footprints, Play, Repeat2 } from 'lucide-react';
import { db, getMeta } from '../db';
import { go, useAutosave, useLibrary, useSessions, useTemplates } from '../hooks';
import { LAST_BACKUP_KEY } from '../lib/backup';
import { bodyHeadline, bodyOf, cloneBody, emptyBody, isBodyEmpty } from '../lib/calc';
import { addDays, daysBetween, formatDateShort, parseDateKey, toDateKey, todayKey } from '../lib/dates';
import { exerciseNames, nextRoutine, routineLastDone, routineOf } from '../lib/insights';
import { newStrength, SessionEditor } from '../components/SessionEditor';
import { firstInSection, resolveOpen, Stepper, type OpenState, type SectionId } from '../components/Stepper';
import { DriveRestoreCard, DriveStatusLine } from '../components/DriveUI';
import { Sheet } from '../components/Sheet';
import { newId } from '../lib/ids';
import { loadSession } from '../lib/loadSession';
import { useDriveState } from '../driveSync';
import type { Session, SessionBody, Template } from '../types';

const weekdayDate = (date: string) => parseDateKey(date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const count = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** "Today", "Tomorrow" or "Yesterday" for days next to today, else nothing. */
function relativeDay(date: string, today: string): string | undefined {
  if (date === today) return 'Today';
  if (date === addDays(today, 1)) return 'Tomorrow';
  if (date === addDays(today, -1)) return 'Yesterday';
  return undefined;
}

function StartPanel({
  sessions,
  templates,
  date,
  onStart,
}: {
  sessions: Session[];
  templates: Template[];
  date: string;
  onStart: (b: SessionBody) => void;
}) {
  // The rotation as of this day: what was done (or planned) before it.
  const before = useMemo(() => sessions.filter((s) => s.date < date), [sessions, date]);
  const lastDone = useMemo(() => routineLastDone(before, templates), [before, templates]);
  const next = useMemo(() => nextRoutine(before, templates, lastDone), [before, templates, lastDone]);
  const nextNames = next ? exerciseNames(next.body) : [];
  const lastLabel = (t: Template) => {
    const d = lastDone.get(t.name);
    return d ? formatDateShort(d) : undefined;
  };
  const today = todayKey();
  const past = sessions.filter((s) => s.date !== date && s.date <= today).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  const others = templates.filter((t) => t !== next);
  const startRoutine = (t: Template) => onStart({ ...cloneBody(t.body, { keepNotes: true }), routine: t.name });
  const scratch = (s: SectionId) => {
    const b = emptyBody();
    if (s === 'warmup') b.warmup.cardio.push({ id: newId(), machine: 'treadmill' });
    else if (s === 'workout') b.workout.exercises.push(newStrength());
    else b.cooldown.core.push(newStrength());
    onStart(b);
  };

  return (
    <>
      {date > today && (
        <p className="plan-note">
          <CalendarClock size={16} /> Planning ahead: set this day up now, then tick sets off on the day.
        </p>
      )}

      {next && (
        <article className="card up-next">
          <div className="row">
            <span className="eyebrow grow">Up next in your rotation</span>
            <Repeat2 size={16} />
          </div>
          <div>
            <div className="h1">{next.name}</div>
            <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
              {[lastLabel(next) ? `Last done ${lastLabel(next)}` : 'Not done yet', count(nextNames.length, 'exercise')].join(' · ')}
            </div>
          </div>
          <div className="chip-list">
            {nextNames
              .slice(0, 4)
              .map((n) => (
                <span key={n} className="chip">
                  {n}
                </span>
              ))}
            {nextNames.length > 4 && <span className="chip">+{nextNames.length - 4}</span>}
          </div>
          <button type="button" className="btn accent" onClick={() => startRoutine(next)}>
            <Play size={16} /> Start {next.name}
          </button>
        </article>
      )}

      {others.length > 0 && (
        <section className="section-block">
          <h2 className="h2">{next ? 'Other routines' : 'Routines'}</h2>
          <div className="routine-grid">
            {others.map((t) => (
              <button key={t.id} type="button" className="routine" onClick={() => startRoutine(t)}>
                <b>{t.name}</b>
                <span>
                  {count(exerciseNames(t.body).length, 'exercise')}
                  {lastLabel(t) ? ` · ${lastLabel(t)}` : ''}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {past.length > 0 && (
        <section className="section-block">
          <h2 className="h2">Repeat a past workout</h2>
          <div className="card flat">
            {past.map((s) => (
              <button key={s.date} type="button" className="li" onClick={() => onStart({ ...cloneBody(s), routine: routineOf(s, templates) })}>
                <span className="grow">
                  <span className="li-title">
                    {weekdayDate(s.date)}
                  </span>
                  <span className="li-sub">
                    {bodyHeadline(s)}
                  </span>
                </span>
                <Copy size={16} className="muted" />
              </button>
            ))}
          </div>
          <button type="button" className="link-btn align-start" onClick={() => go('/history')}>
            See all in History <ArrowRight size={16} />
          </button>
        </section>
      )}

      <section className="section-block">
        <h2 className="h2">{next || past.length ? 'Or start from scratch' : 'Start logging'}</h2>
        <div className="scratch">
          <button type="button" onClick={() => scratch('warmup')}>
            <Footprints size={20} />
            Warm up
          </button>
          <button type="button" onClick={() => scratch('workout')}>
            <Dumbbell size={20} />
            Workout
          </button>
          <button type="button" onClick={() => scratch('core')}>
            <Activity size={20} />
            Core
          </button>
        </div>
      </section>
    </>
  );
}

export function SessionScreen({ date }: { date: string }) {
  const today = todayKey();
  const isToday = date === today;
  const sessions = useSessions();
  const templates = useTemplates();
  const library = useLibrary(sessions, templates);

  const [body, setBody] = useState<SessionBody | null>(null);
  const [open, setOpen] = useState<OpenState>(undefined);
  const createdAt = useRef<number>(Date.now());

  const { schedule, flush } = useAutosave<{ date: string; body: SessionBody }>(async ({ date: d, body: b }) => {
    if (isBodyEmpty(b)) {
      await db.sessions.delete(d);
    } else {
      await db.sessions.put({ ...b, date: d, createdAt: createdAt.current, updatedAt: Date.now() });
    }
  });

  // Load the session for this date (reconnecting to storage if it hangs); flush pending saves on leave.
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setBody(null);
    setLoadError(null);
    loadSession(db, date).then(
      (s) => {
        if (cancelled) return;
        createdAt.current = s?.createdAt ?? Date.now();
        setBody(s ? bodyOf(s) : emptyBody());
      },
      (e: unknown) => {
        if (cancelled) return;
        console.error('Loading', date, 'failed', e);
        setLoadError(e instanceof Error ? `${e.name}: ${e.message}` : String(e));
      },
    );
    return () => {
      cancelled = true;
      flush();
    };
  }, [date, flush, attempt]);

  // Browser storage normally answers in milliseconds; if it hangs, say so instead of "Loading…" forever.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (body) return;
    const t = window.setTimeout(() => setSlow(true), 8000);
    return () => window.clearTimeout(t);
  }, [body, attempt]);

  const update = (b: SessionBody) => {
    setBody(b);
    schedule({ date, body: b });
  };

  const lastFileBackup = useLiveQuery(() => getMeta<string>(LAST_BACKUP_KEY), []);
  const drive = useDriveState();
  const sessionCount = sessions?.length ?? 0;
  // Either a backup file or a Google Drive backup counts.
  const lastBackupMs = Math.max(lastFileBackup ? Date.parse(lastFileBackup) : 0, drive?.connected ? drive.lastBackupAt ?? 0 : 0);
  const needsBackup = isToday && sessionCount >= 3 && (!lastBackupMs || daysBetween(toDateKey(new Date(lastBackupMs)), today) >= 14);
  const appIsEmpty = sessions !== undefined && templates !== undefined && sessions.length === 0 && templates.length === 0;

  const [saveName, setSaveName] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const openSave = () => {
    setSaveError(null);
    setSaveName(body?.routine ?? '');
  };
  const saveRoutine = async () => {
    if (!body || !saveName?.trim()) return;
    const now = Date.now();
    const name = saveName.trim();
    const { routine: _r, ...rest } = cloneBody(body, { keepNotes: true });
    try {
      await db.templates.add({ name, body: rest, createdAt: now, updatedAt: now });
    } catch (e) {
      console.error('Saving routine failed', e);
      setSaveError(`Couldn't save the routine (${e instanceof Error ? e.message : String(e)}). Your day is still saved. Try again.`);
      return;
    }
    update({ ...body, routine: name });
    setSaveName(null);
    setSavedMsg(`Saved routine “${name}”.`);
    window.setTimeout(() => setSavedMsg(null), 4000);
  };

  const empty = body ? isBodyEmpty(body) : false;
  const openId = body ? resolveOpen(body, open) : null;
  const jump = (s: SectionId) => {
    if (!body) return;
    setOpen(firstInSection(body, s));
    requestAnimationFrame(() => document.getElementById('sec-' + s)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const deleteDay = () => {
    if (!body || !window.confirm(`Delete everything logged on ${formatDateShort(date)}?`)) return;
    setOpen(undefined);
    update(emptyBody());
  };

  return (
    <div className="screen">
      <header className="top">
        <div className="top-row">
          <button type="button" className="icon-btn plain" aria-label="Previous day" onClick={() => go('/day/' + addDays(date, -1))}>
            <ChevronLeft size={22} />
          </button>
          <div className="title">
            <span className="eyebrow">{isToday ? `Today · ${weekdayDate(date)}` : (relativeDay(date, today) ?? weekdayDate(date))}</span>
            <span className="h1">{body?.routine || (isToday ? 'Today' : formatDateShort(date))}</span>
          </div>
          {!isToday && (
            <button type="button" className="today-btn" onClick={() => go('/')}>
              Today
            </button>
          )}
          <button
            type="button"
            className="icon-btn plain"
            aria-label="Next day"
            onClick={() => {
              const next = addDays(date, 1);
              go(next === today ? '/' : '/day/' + next);
            }}
          >
            <ChevronRight size={22} />
          </button>
          {body && !empty && (
            <div className="item-menu">
              <button type="button" className="icon-btn" aria-label="Day options" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
                <Ellipsis size={20} />
              </button>
              {menuOpen && (
                <div className="menu-pop" role="menu" onClick={() => setMenuOpen(false)}>
                  <button type="button" role="menuitem" onClick={openSave}>
                    Save as routine
                  </button>
                  <button type="button" role="menuitem" className="danger" onClick={deleteDay}>
                    Delete this day
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
        {body && !empty && <Stepper body={body} openId={openId} onJump={jump} />}
      </header>

      {needsBackup && (
        <div className="banner">
          <span>
            {lastBackupMs ? 'No backup for 2+ weeks.' : 'Your workouts are only on this phone.'}{' '}
            {drive?.connected ? 'Back up to Google Drive.' : 'Turn on Google Drive backup.'}
          </span>
          <button type="button" className="link-btn" onClick={() => go('/settings/backup')}>
            Back up
          </button>
        </div>
      )}

      {isToday && appIsEmpty && <DriveRestoreCard />}

      {!body ? (
        slow || loadError ? (
          <div className="card" role="alert">
            <div className="ex-name">{loadError ? `Couldn't load ${formatDateShort(date)}` : 'Your data is taking too long to load'}</div>
            <p className="muted">
              The phone's browser storage isn't responding. Your workouts are still saved. Tap Try again; if that doesn't help, close the
              app completely (swipe it away from recent apps) and open it again.
            </p>
            {loadError && <p className="small-note">Details: {loadError}</p>}
            <button type="button" className="btn accent" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </button>
            <button type="button" className="btn quiet" onClick={() => window.location.reload()}>
              Reload app
            </button>
          </div>
        ) : (
          <div className="muted center">Loading…</div>
        )
      ) : empty ? (
        <StartPanel sessions={sessions ?? []} templates={templates ?? []} date={date} onStart={(b) => { setOpen(undefined); update(b); }} />
      ) : (
        <>
          <SessionEditor body={body} onChange={update} library={library} date={date} sessions={sessions} open={open} onOpen={setOpen} />
          <DriveStatusLine />
          <button type="button" className="btn secondary" onClick={openSave}>
            <BookmarkPlus size={16} /> Save as routine
          </button>
          {savedMsg && (
            <p className="small-note center" role="status">
              {savedMsg}
            </p>
          )}
        </>
      )}

      {saveName !== null && (
        <Sheet label="Save as routine" onClose={() => setSaveName(null)}>
          <div className="ex-name">Save as routine</div>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void saveRoutine();
            }}
          >
            <input className="text-input" autoFocus placeholder="Routine name, e.g. Push day" value={saveName} onChange={(e) => setSaveName(e.target.value)} />
            <p className="small-note">Saves today's exercises and numbers. Start it any day from the Today screen.</p>
            {saveError && (
              <p className="error" role="alert">
                {saveError}
              </p>
            )}
            <button type="submit" className="btn accent" disabled={!saveName.trim()}>
              Save routine
            </button>
          </form>
        </Sheet>
      )}
    </div>
  );
}
