import { useMemo, useState } from 'react';
import { ArrowLeft, Search, Trophy } from 'lucide-react';
import { go, useSessions } from '../hooks';
import { addToBests, bestsOf, entryStats, exerciseHistory, formatDuration, formatKg, isSetFilled, normalizeName, prSets, setSummary, type Bests, type HistoryPoint } from '../lib/calc';
import { formatDateShort, todayKey } from '../lib/dates';
import { avgRpe, daysAgoKey, prTimeline } from '../lib/insights';
import { LineChart, Sparkline, type ChartPoint } from '../components/LineChart';
import type { Session } from '../types';

interface ExerciseRow {
  key: string;
  name: string;
  history: HistoryPoint[];
  bests: Bests;
  timed: boolean;
}

function exerciseRows(sessions: Session[]): ExerciseRow[] {
  const keys = new Map<string, string>();
  for (const s of [...sessions].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const e of [...s.workout.exercises, ...s.cooldown.core]) {
      const k = normalizeName(e.name);
      if (k && e.sets.some(isSetFilled)) keys.set(k, e.name.trim());
    }
  }
  return [...keys].map(([key, name]) => {
    const history = exerciseHistory(sessions, key);
    return { key, name, history, bests: bestsOf(history), timed: history[history.length - 1].entry.measure === 'time' };
  });
}

/** The headline number per session: heaviest set, else longest hold, else most reps. */
function mainValue(p: HistoryPoint, weighted: boolean, timed: boolean): number | undefined {
  const st = entryStats(p.entry);
  return weighted ? st.topWeight : timed ? st.maxDuration : st.maxReps;
}

function bestText(r: ExerciseRow): string {
  if (r.bests.topWeight) return `${formatKg(r.bests.topWeight)} kg`;
  if (r.timed && r.bests.maxDuration) return formatDuration(r.bests.maxDuration);
  if (r.bests.maxReps) return `${r.bests.maxReps} reps`;
  return '';
}

const count = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function ProgressScreen() {
  const sessions = useSessions();
  const [q, setQ] = useState('');
  const today = todayKey();
  const rows = useMemo(() => (sessions ? exerciseRows(sessions) : []), [sessions]);
  const prs = useMemo(() => {
    const cutoff = daysAgoKey(today, 30);
    return prTimeline(sessions ?? []).filter((e) => e.date >= cutoff).reverse();
  }, [sessions, today]);
  const filtered = rows
    .filter((r) => r.key.includes(normalizeName(q)))
    .sort((a, b) => b.history[b.history.length - 1].date.localeCompare(a.history[a.history.length - 1].date) || a.name.localeCompare(b.name));

  return (
    <div className="screen">
      <header className="top">
        <div className="top-row">
          <div className="title">
            <span className="eyebrow">{count(rows.length, 'exercise')}</span>
            <span className="h1">Progress</span>
          </div>
        </div>
      </header>

      {prs.length > 0 && (
        <article className="card pr-card">
          <div className="row">
            <Trophy size={20} style={{ color: 'var(--pr)' }} />
            <span className="grow" style={{ fontWeight: 650 }}>
              {count(prs.length, 'PR')} in the last 30 days
            </span>
          </div>
          <div className="pr-strip">
            {prs.map((p) => (
              <button key={p.date + p.key} type="button" className="pr-pill" onClick={() => go('/progress/' + encodeURIComponent(p.key))}>
                <span className="muted">
                  {p.name} · {formatDateShort(p.date)}
                </span>
                <b>{p.label}</b>
              </button>
            ))}
          </div>
        </article>
      )}

      {rows.length > 6 && (
        <label className="search">
          <Search size={16} />
          <input type="search" placeholder="Search exercises" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      )}

      {sessions && rows.length === 0 && <div className="empty">Log some exercises and your progress will show up here.</div>}

      {filtered.length > 0 && (
        <div className="card flat">
          {filtered.map((r) => {
            const weighted = !!r.bests.topWeight;
            const spark = r.history
              .slice(-8)
              .map((p) => mainValue(p, weighted, r.timed))
              .filter((v): v is number => v !== undefined);
            return (
              <button key={r.key} type="button" className="li" onClick={() => go('/progress/' + encodeURIComponent(r.key))}>
                <span className="grow">
                  <span className="li-title" style={{ display: 'block' }}>
                    {r.name}
                  </span>
                  <span className="li-sub" style={{ display: 'block' }}>
                    {count(r.history.length, 'session')} · {formatDateShort(r.history[r.history.length - 1].date)}
                  </span>
                </span>
                <Sparkline values={spark} />
                <span className="li-end" style={{ minWidth: 64 }}>
                  {bestText(r)}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

type Metric = 'top' | 'e1rm' | 'volume' | 'reps' | 'time';

export function ExerciseProgressScreen({ exerciseKey }: { exerciseKey: string }) {
  const sessions = useSessions();
  const history = useMemo(() => (sessions ? exerciseHistory(sessions, exerciseKey) : []), [sessions, exerciseKey]);
  const weighted = history.some((p) => entryStats(p.entry).topWeight);
  const timed = !weighted && history.some((p) => p.entry.measure === 'time');
  const [metric, setMetric] = useState<Metric | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const m: Metric = metric ?? (weighted ? 'top' : timed ? 'time' : 'reps');
  const today = todayKey();

  // PR flags per session (against the days before it).
  const prDates = useMemo(() => {
    const out = new Set<string>();
    const running: Bests = {};
    history.forEach((p, i) => {
      if (i > 0 && prSets(p.entry, running, true).size > 0) out.add(p.date);
      addToBests(running, p.entry);
    });
    return out;
  }, [history]);

  if (!sessions) return <div className="screen muted center">Loading…</div>;
  const name = history[history.length - 1]?.entry.name ?? exerciseKey;
  const bests = bestsOf(history);
  const rpe = avgRpe(history);

  const points: ChartPoint[] = history
    .map((p) => {
      const st = entryStats(p.entry);
      const v = { top: st.topWeight, e1rm: st.bestE1rm, volume: st.volume || undefined, reps: st.maxReps, time: st.maxDuration }[m];
      return v === undefined ? null : { date: p.date, value: v };
    })
    .filter((p): p is ChartPoint => p !== null);

  const round = (v: number) => formatKg(Math.round(v * 10) / 10);
  const unit = m === 'time' ? '' : m === 'reps' ? 'reps' : 'kg';
  const show = (v: number) => (m === 'time' ? formatDuration(v) : m === 'volume' ? Math.round(v).toLocaleString() : round(v));
  const shown = sel !== null && sel < points.length ? sel : points.length - 1;
  const cur = points[shown];
  // Change over the 4 weeks up to the selected point.
  const from = cur && points.find((p) => p.date >= daysAgoKey(cur.date, 28));
  const delta = cur && from && from !== cur ? cur.value - from.value : 0;

  const options: { value: Metric; label: string }[] = weighted
    ? [
        { value: 'top', label: 'Heaviest' },
        { value: 'e1rm', label: 'Est. 1RM' },
        { value: 'volume', label: 'Volume' },
      ]
    : [];

  return (
    <div className="screen">
      <header className="top">
        <div className="top-row">
          <button type="button" className="icon-btn" aria-label="Back to Progress" onClick={() => go('/progress')}>
            <ArrowLeft size={20} />
          </button>
          <div className="title">
            <span className="eyebrow">Progress</span>
            <span className="h1">{name}</span>
          </div>
        </div>
      </header>

      {history.length === 0 ? (
        <div className="empty">No logged sets for this exercise.</div>
      ) : (
        <>
          {options.length > 1 && (
            <div className="seg" role="tablist">
              {options.map((o) => (
                <button key={o.value} type="button" role="tab" aria-selected={m === o.value} className={m === o.value ? 'on' : ''} onClick={() => setMetric(o.value)}>
                  {o.label}
                </button>
              ))}
            </div>
          )}
          {cur && (
            <div className="card">
              <div className="big-read">
                <b>{show(cur.value)}</b>
                {unit && <span className="muted">{unit}</span>}
                {delta !== 0 && (
                  <span className="delta">
                    {delta > 0 ? '↑' : '↓'} {m === 'time' ? formatDuration(Math.abs(delta)) : `${show(Math.abs(delta))}${unit && ' ' + unit}`} in 4 wks
                  </span>
                )}
              </div>
              <span className="small-note">
                {formatDateShort(cur.date)}
                {cur.value === Math.max(...points.map((p) => p.value)) && points.length > 1 ? ' · best' : ''}
              </span>
              <LineChart points={points} selected={shown} onSelect={setSel} axisLabel={(v) => (m === 'time' ? formatDuration(v) : String(Math.round(v)))} />
            </div>
          )}
          <div className="stats two">
            {weighted && (
              <div className="stat">
                <b>{formatKg(bests.topWeight)} kg</b>
                <span>Heaviest</span>
              </div>
            )}
            {weighted && bests.maxVolume && (
              <div className="stat">
                <b>{Math.round(bests.maxVolume).toLocaleString()}</b>
                <span>Best volume kg</span>
              </div>
            )}
            {!weighted && timed && (
              <div className="stat">
                <b>{formatDuration(bests.maxDuration)}</b>
                <span>Longest</span>
              </div>
            )}
            {!weighted && !timed && (
              <div className="stat">
                <b>{bests.maxReps ?? '–'}</b>
                <span>Most reps</span>
              </div>
            )}
            <div className="stat">
              <b>{history.length}</b>
              <span>Sessions</span>
            </div>
            {rpe !== undefined && (
              <div className="stat">
                <b>{rpe.toFixed(1)}</b>
                <span>Avg RPE</span>
              </div>
            )}
          </div>
          {weighted && <p className="small-note">Weights are totals. Per-side entries count both sides plus the bar.</p>}
          <section className="section-block">
            <h2 className="h2">Sessions</h2>
            <div className="card flat">
              {[...history].reverse().map((p) => (
                <button key={p.date + p.entry.id} type="button" className="li" onClick={() => go(p.date === today ? '/' : '/day/' + p.date)}>
                  <span className="grow">
                    <span className="li-title" style={{ display: 'block' }}>
                      {formatDateShort(p.date)}
                      {prDates.has(p.date) && (
                        <span className="chip pr" style={{ marginLeft: 6 }}>
                          PR
                        </span>
                      )}
                    </span>
                    <span className="li-sub num-font" style={{ display: 'block' }}>
                      {setSummary(p.entry)}
                    </span>
                  </span>
                  {p.entry.rpe && <span className="chip">RPE {p.entry.rpe}</span>}
                </button>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
