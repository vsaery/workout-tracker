import { useEffect, useRef, useState } from 'react';
import { BellRing, Flame, MoonStar } from 'lucide-react';
import { useSessions, useTemplates } from '../hooks';
import { disableReminders, remindersAvailable, saveReminders, sendTestReminder, syncReminderContext, useReminderState } from '../reminders';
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
