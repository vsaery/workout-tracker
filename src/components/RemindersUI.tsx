import { useEffect, useRef, useState } from 'react';
import { BellRing, Flame, MoonStar, RefreshCw } from 'lucide-react';
import { useSessions, useTemplates } from '../hooks';
import {
  disableReminders,
  fetchReminderLog,
  remindersAvailable,
  saveReminders,
  sendTestReminder,
  syncReminderContext,
  useReminderState,
  type ReminderLogEntry,
} from '../reminders';
import { formatTime, PLAN_TIME, scheduleSummary, WEEK_ORDER, type ReminderSettings } from '../lib/reminders';

const LETTER = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_NAME = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function Switch({ on, icon, title, sub, onClick, disabled }: { on: boolean; icon: React.ReactNode; title: string; sub: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="gi" role="switch" aria-checked={on} onClick={onClick} disabled={disabled}>
      <span className="ic">{icon}</span>
      <span className="grow">
        <span className="li-title" style={{ display: 'block' }}>
          {title}
        </span>
        <span className="li-sub wrap" style={{ display: 'block' }}>
          {sub}
        </span>
      </span>
      <span className={'toggle' + (on ? ' on' : '')} aria-hidden="true" />
    </button>
  );
}

/** Settings rows: gym reminders, schedule, plan-tomorrow and personalising. */
export function RemindersRows() {
  const state = useReminderState();
  const [draft, setDraft] = useState<ReminderSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const firstDraft = useRef(true);

  // Save edits a moment after the last change (time pickers fire on every scroll step).
  useEffect(() => {
    if (!draft || !state?.enabled) return;
    if (firstDraft.current) {
      firstDraft.current = false;
      return;
    }
    const t = window.setTimeout(() => {
      setError(null);
      saveReminders(draft).catch((e: Error) => setError(e.message));
    }, 800);
    return () => window.clearTimeout(t);
  }, [draft, state?.enabled]);

  if (!remindersAvailable() || !state) return null;
  const s: ReminderSettings = draft ?? state;
  const edit = (patch: Partial<ReminderSettings>) => {
    firstDraft.current = false;
    setNote(null);
    setDraft({ days: s.days, gymTime: s.gymTime, plan: s.plan, personalise: s.personalise, ...patch });
  };

  const toggle = async () => {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      if (state.enabled) await disableReminders();
      else {
        await saveReminders(s);
        setNote('Reminders are on. Tap “Send a test” to see one.');
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const r = await sendTestReminder();
      setNote(`Sent: “${r.body}”${r.source === 'pool' ? ' (from the backup list)' : ''}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Switch
        on={state.enabled}
        icon={<BellRing size={20} />}
        title="Gym reminders"
        sub={busy && !state.enabled ? 'Turning on…' : state.enabled ? `${scheduleSummary(s)} · from 30 min before` : 'Pushes before the gym, written fresh each time'}
        onClick={() => void toggle()}
        disabled={busy}
      />
      {state.enabled && (
        <div className="gi-body">
          <div className="reminder-field">
            <span className="li-sub">Gym days</span>
            <div className="day-picker" role="group" aria-label="Gym days">
              {WEEK_ORDER.map((d) => {
                const on = s.days.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    className={on ? 'on' : ''}
                    aria-pressed={on}
                    aria-label={DAY_NAME[d]}
                    onClick={() => edit({ days: on ? s.days.filter((x) => x !== d) : [...s.days, d] })}
                  >
                    {LETTER[d]}
                  </button>
                );
              })}
            </div>
          </div>
          <label className="reminder-field">
            <span className="li-sub">Gym time</span>
            <input className="text-input time-input" type="time" value={s.gymTime} onChange={(e) => e.target.value && edit({ gymTime: e.target.value })} />
          </label>
          <p className="small-note">Three pushes on gym days: 30 and 15 minutes before, and at {formatTime(s.gymTime)}.{' '}
            {s.personalise ? 'They stop once you’ve logged a workout that day.' : 'Turn on “Use my streak and plan” to stop them once you’ve logged a workout that day.'}
          </p>
        </div>
      )}
      {state.enabled && (
        <>
          <Switch
            on={s.plan}
            icon={<MoonStar size={20} />}
            title={`Plan tomorrow at ${formatTime(PLAN_TIME)}`}
            sub="On nights before gym days; opens tomorrow so you can pick a routine"
            onClick={() => edit({ plan: !s.plan })}
          />
          <Switch
            on={s.personalise}
            icon={<Flame size={20} />}
            title="Use my streak and plan"
            sub="Shares last workout date, week streak and next routine. Never sets or weights."
            onClick={() => edit({ personalise: !s.personalise })}
          />
        </>
      )}
      {(state.enabled || error || note) && (
        <div className="gi-body">
          {state.enabled && (
            <button type="button" className="btn compact secondary" disabled={busy} onClick={() => void test()}>
              {busy ? 'Sending…' : 'Send a test'}
            </button>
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

const KIND_LABEL: Record<ReminderLogEntry['kind'], string> = {
  'gym-30': '30 min before',
  'gym-15': '15 min before',
  'gym-0': 'Gym time',
  plan: 'Plan tomorrow',
  test: 'Test',
};

function outcomeOf(e: ReminderLogEntry): { label: string; tone: 'ok' | 'warn' | 'muted' } {
  switch (e.outcome) {
    case 'sent':
      return { label: 'Sent', tone: 'ok' };
    case 'failed':
      return { label: `Refused${e.status ? ` (${e.status})` : ''}`, tone: 'warn' };
    case 'trained':
      return { label: 'Skipped: workout logged', tone: 'muted' };
    case 'missed':
      return { label: 'Missed (service ran late)', tone: 'warn' };
  }
}

/** Settings → Notifications: what the reminder service sent lately, newest first. */
export function ReminderLog() {
  const state = useReminderState();
  const [log, setLog] = useState<ReminderLogEntry[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setBusy(true);
    setError(null);
    try {
      setLog(await fetchReminderLog());
    } catch (e) {
      setError(navigator.onLine ? (e as Error).message : 'You’re offline. Connect to see recent reminders.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (state?.enabled && state.id) void load();
    // Load once when the page opens (and when reminders get turned on).
  }, [state?.enabled, state?.id]);

  if (!remindersAvailable() || !state?.enabled) return null;
  const when = (ms: number) => new Date(ms).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

  return (
    <section className="section-block">
      <div className="section-head">
        <h2 className="h2">Recent reminders</h2>
        <button type="button" className="icon-btn" aria-label="Refresh recent reminders" disabled={busy} onClick={() => void load()}>
          <RefreshCw size={18} />
        </button>
      </div>
      <div className="group">
        {log && log.length > 0 ? (
          log.map((e, i) => {
            const o = outcomeOf(e);
            return (
              <div className="gi reminder-log" key={`${e.at}-${e.kind}-${i}`}>
                <span className="grow">
                  <span className="li-sub" style={{ display: 'block' }}>
                    {when(e.at)} · {KIND_LABEL[e.kind]}
                  </span>
                  {e.body ? (
                    <span className="li-sub wrap log-body" style={{ display: 'block' }}>
                      <b>{e.title}</b> {e.body}
                    </span>
                  ) : null}
                </span>
                <span className={'status' + (o.tone === 'ok' ? ' ok' : o.tone === 'warn' ? ' warn' : '')}>{o.label}</span>
              </div>
            );
          })
        ) : (
          <div className="gi-body">
            <p className="small-note">{busy ? 'Loading…' : log ? 'Nothing sent yet. Reminders show up here as they go out.' : ''}</p>
          </div>
        )}
        {error && (
          <div className="gi-body">
            <p className="error">{error}</p>
          </div>
        )}
      </div>
      <p className="small-note">
        “Sent” means your phone’s push service accepted it. If one says Sent but never showed up, check Android Settings → Apps → Workouts → Notifications, and that battery
        saver isn’t restricting the app.
      </p>
    </section>
  );
}

/** Keeps the reminder service's workout facts current while the app is in use. Renders nothing. */
export function ReminderSync() {
  const sessions = useSessions();
  const templates = useTemplates();
  useEffect(() => {
    if (!remindersAvailable() || !sessions || !templates) return;
    const t = window.setTimeout(() => void syncReminderContext(), 5000);
    return () => window.clearTimeout(t);
  }, [sessions, templates]);
  useEffect(() => {
    if (!remindersAvailable()) return;
    const onHide = () => {
      if (document.visibilityState === 'hidden') void syncReminderContext();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);
  return null;
}
