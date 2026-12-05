import { useMemo, useState } from 'react';
import { go, useSessions } from '../hooks';
import { bodyHeadline, isSetFilled } from '../lib/calc';
import { formatDateShort, toDateKey, todayKey } from '../lib/dates';
import { IconChevron } from '../components/icons';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export function HistoryScreen() {
  const sessions = useSessions();
  const now = new Date();
  const [month, setMonth] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const today = todayKey();

  const byDate = useMemo(() => new Map((sessions ?? []).map((s) => [s.date, s])), [sessions]);

  const first = new Date(month.y, month.m, 1);
  const daysInMonth = new Date(month.y, month.m + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7; // Monday-first
  const cells: (string | null)[] = [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => toDateKey(new Date(month.y, month.m, i + 1))),
  ];
  const prefix = `${month.y}-${String(month.m + 1).padStart(2, '0')}`;
  const inMonth = (sessions ?? []).filter((s) => s.date.startsWith(prefix)).sort((a, b) => b.date.localeCompare(a.date));
  const shift = (d: number) => {
    const n = new Date(month.y, month.m + d, 1);
    setMonth({ y: n.getFullYear(), m: n.getMonth() });
  };
  const isCurrentMonth = month.y === now.getFullYear() && month.m === now.getMonth();

  return (
    <div className="screen">
      <header className="screen-head">
        <h1>History</h1>
        <span className="muted">{sessions ? `${sessions.length} total` : ''}</span>
      </header>

      <div className="calendar card">
        <div className="cal-head">
          <button type="button" className="icon-btn" aria-label="Previous month" onClick={() => shift(-1)}>
            <IconChevron dir="left" />
          </button>
          <strong>{first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</strong>
          <button type="button" className="icon-btn" aria-label="Next month" disabled={isCurrentMonth} onClick={() => shift(1)}>
            <IconChevron dir="right" />
          </button>
        </div>
        <div className="cal-grid">
          {WEEKDAYS.map((d, i) => (
            <span key={i} className="cal-wd">
              {d}
            </span>
          ))}
          {cells.map((key, i) =>
            key ? (
              <button
                key={key}
                type="button"
                disabled={key > today}
                className={'cal-day' + (byDate.has(key) ? ' has' : '') + (key === today ? ' today' : '')}
                aria-label={formatDateShort(key) + (byDate.has(key) ? ', workout logged' : '')}
                onClick={() => go(key === today ? '/' : '/day/' + key)}
              >
                {Number(key.slice(8))}
              </button>
            ) : (
              <span key={'e' + i} />
            ),
          )}
        </div>
        <div className="muted cal-foot">
          {inMonth.length} workout{inMonth.length === 1 ? '' : 's'} this month · tap a day to view or log
        </div>
      </div>

      <div className="list">
        {inMonth.map((s) => {
          const strength = [...s.workout.exercises, ...s.cooldown.core];
          const sets = strength.reduce((a, e) => a + e.sets.filter(isSetFilled).length, 0);
          const cardio = s.warmup.cardio.length + s.cooldown.cardio.length;
          return (
            <button key={s.date} type="button" className="list-item" onClick={() => go(s.date === today ? '/' : '/day/' + s.date)}>
              <span className="list-title">
                {new Date(s.date + 'T00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
              </span>
              <span>{bodyHeadline(s)}</span>
              <span className="muted">
                {[strength.length && `${strength.length} exercises`, sets && `${sets} sets`, cardio && `${cardio} cardio`]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
