import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { go, useSessions, useTemplates } from '../hooks';
import { formatDateShort, parseDateKey, toDateKey, todayKey } from '../lib/dates';
import { filledSetCount, loggedBy, prCountByDate, prTimeline, routineOf, weekStats } from '../lib/insights';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const count = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function HistoryScreen() {
  const sessions = useSessions();
  const templates = useTemplates();
  const now = new Date();
  const [month, setMonth] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const today = todayKey();

  const byDate = useMemo(() => new Map((sessions ?? []).map((s) => [s.date, s])), [sessions]);
  // Days planned ahead show on the calendar but don't count as logged or as PRs.
  const logged = useMemo(() => loggedBy(sessions ?? [], today), [sessions, today]);
  const prs = useMemo(() => prCountByDate(prTimeline(logged)), [logged]);
  const stats = useMemo(() => weekStats(sessions ?? [], today), [sessions, today]);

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
  const futureMonth = month.y * 12 + month.m > now.getFullYear() * 12 + now.getMonth();
  const open = (date: string) => go(date === today ? '/' : '/day/' + date);

  return (
    <div className="screen">
      <header className="top">
        <div className="top-row">
          <div className="title">
            <span className="eyebrow">{sessions ? `${count(logged.length, 'workout')} logged` : ' '}</span>
            <span className="h1">History</span>
          </div>
        </div>
      </header>

      <div className="stats">
        <div className="stat">
          <b>{stats.workouts}</b>
          <span>this week</span>
        </div>
        <div className="stat">
          <b>{stats.streak}</b>
          <span>week streak</span>
        </div>
        <div className="stat">
          <b>{stats.sets}</b>
          <span>sets this week</span>
        </div>
      </div>

      <div className="card">
        <div className="row">
          <button type="button" className="icon-btn plain" aria-label="Previous month" onClick={() => shift(-1)}>
            <ChevronLeft size={20} />
          </button>
          <b className="grow center">{first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</b>
          <button type="button" className="icon-btn plain" aria-label="Next month" onClick={() => shift(1)}>
            <ChevronRight size={20} />
          </button>
        </div>
        <div className="cal">
          {WEEKDAYS.map((d, i) => (
            <span key={i} className="wd">
              {d}
            </span>
          ))}
          {cells.map((key, i) =>
            key ? (
              <button
                key={key}
                type="button"
                className={'d' + (byDate.has(key) ? (key > today ? ' planned' : ' has') : key > today ? ' future' : '') + (prs.has(key) ? ' pr' : '') + (key === today ? ' today' : '')}
                aria-label={formatDateShort(key) + (byDate.has(key) ? (key > today ? ', planned' : ', workout logged') : '') + (prs.has(key) ? ', PR' : '')}
                onClick={() => open(key)}
              >
                {Number(key.slice(8))}
              </button>
            ) : (
              <span key={'e' + i} />
            ),
          )}
        </div>
      </div>

      {inMonth.length > 0 ? (
        <section className="section-block">
          <h2 className="h2">{first.toLocaleDateString(undefined, { month: 'long' })}</h2>
          <div className="card flat">
            {inMonth.map((s) => {
              const strength = s.workout.exercises.length + s.cooldown.core.length;
              const cardio = s.warmup.cardio.length + s.cooldown.cardio.length;
              const routine = routineOf(s, templates ?? []);
              const pr = prs.get(s.date);
              return (
                <button key={s.date} type="button" className="li" onClick={() => open(s.date)}>
                  <span className="grow">
                    <span className="row" style={{ gap: 8 }}>
                      <span className="li-title">{parseDateKey(s.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
                      {s.date > today && <span className="chip">Planned</span>}
                      {routine && <span className="chip accent">{routine}</span>}
                      {pr && <span className="chip pr">{pr} PR</span>}
                    </span>
                    <span className="li-sub">
                      {[strength && count(strength, 'exercise'), filledSetCount(s) && count(filledSetCount(s), 'set'), cardio && `${cardio} cardio`]
                        .filter(Boolean)
                        .join(' · ') || 'Notes only'}
                    </span>
                  </span>
                  <ChevronRight size={18} className="muted" />
                </button>
              );
            })}
          </div>
        </section>
      ) : (
        sessions && <div className="empty">{futureMonth ? 'Nothing planned this month. Tap a day to plan one.' : 'No workouts this month. Tap a day to log one.'}</div>
      )}
    </div>
  );
}
