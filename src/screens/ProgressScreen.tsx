import { useMemo, useState } from 'react';
import { go, useSessions } from '../hooks';
import {
  bestsOf,
  entryStats,
  exerciseHistory,
  formatDuration,
  formatKg,
  isSetFilled,
  normalizeName,
  prSets,
  setSummary,
  type Bests,
} from '../lib/calc';
import { formatDateShort, toDateKey, todayKey } from '../lib/dates';
import { LineChart, type ChartPoint } from '../components/LineChart';
import { Segmented } from '../components/inputs';
import type { Session } from '../types';

interface ExerciseRow {
  key: string;
  name: string;
  count: number;
  lastDate: string;
  bests: Bests;
  timed: boolean;
}

function exerciseRows(sessions: Session[]): ExerciseRow[] {
  const keys = new Map<string, string>();
  const ordered = [...sessions].sort((a, b) => a.date.localeCompare(b.date));
  for (const s of ordered) {
    for (const e of [...s.workout.exercises, ...s.cooldown.core]) {
      const k = normalizeName(e.name);
      if (k && e.sets.some(isSetFilled)) keys.set(k, e.name.trim());
    }
  }
  return [...keys].map(([key, name]) => {
    const h = exerciseHistory(sessions, key);
    return {
      key,
      name,
      count: h.length,
      lastDate: h[h.length - 1].date,
      bests: bestsOf(h),
      timed: h[h.length - 1].entry.measure === 'time',
    };
  });
}

function bestLine(r: ExerciseRow): string {
  if (r.bests.topWeight) return `Best ${formatKg(r.bests.topWeight)} kg`;
  if (r.timed && r.bests.maxDuration) return `Best ${formatDuration(r.bests.maxDuration)}`;
  if (r.bests.maxReps) return `Best ${r.bests.maxReps} reps`;
  return '';
}

/** Exercises that set a PR in the last 30 days, newest first. */
function recentPRs(sessions: Session[]): { name: string; date: string }[] {
  const out: { name: string; date: string }[] = [];
  const d = new Date();
  d.setDate(d.getDate() - 30);
  const cutoff = toDateKey(d);
  const ordered = [...sessions].sort((a, b) => a.date.localeCompare(b.date));
  const seen = new Map<string, ReturnType<typeof exerciseHistory>>();
  for (const s of ordered) {
    for (const e of [...s.workout.exercises, ...s.cooldown.core]) {
      const k = normalizeName(e.name);
      if (!k || !e.sets.some(isSetFilled)) continue;
      const prev = seen.get(k) ?? [];
      if (s.date >= cutoff &&prSets(e, bestsOf(prev), prev.length > 0).size > 0) {
        out.push({ name: e.name.trim(), date: s.date });
      }
      seen.set(k, [...prev, { date: s.date, entry: e }]);
    }
  }
  return out.reverse();
}

export function ProgressScreen() {
  const sessions = useSessions();
  const [q, setQ] = useState('');
  const rows = useMemo(() => (sessions ? exerciseRows(sessions) : []), [sessions]);
  const prs = useMemo(() => (sessions ? recentPRs(sessions) : []), [sessions]);
  const filtered = rows
    .filter((r) => r.key.includes(normalizeName(q)))
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate) || a.name.localeCompare(b.name));

  return (
    <div className="screen">
      <header className="screen-head">
        <h1>Progress</h1>
      </header>
      {prs.length > 0 && (
        <div className="card pr-card">
          <strong>🏆 {prs.length} PR{prs.length === 1 ? '' : 's'} in the last 30 days</strong>
          <div className="muted">
            {prs
              .slice(0, 5)
              .map((p) => `${p.name} (${formatDateShort(p.date)})`)
              .join(', ')}
          </div>
        </div>
      )}
      {rows.length > 6 && (
        <input className="text-input search" type="search" placeholder="Search exercises" value={q} onChange={(e) => setQ(e.target.value)} />
      )}
      {sessions && rows.length === 0 && <div className="empty">Log some exercises and your progress will show up here.</div>}
      <div className="list">
        {filtered.map((r) => (
          <button key={r.key} type="button" className="list-item" onClick={() => go('/progress/' + encodeURIComponent(r.key))}>
            <span className="list-title">{r.name}</span>
            <span className="muted">
              {r.count} session{r.count === 1 ? '' : 's'} · last {formatDateShort(r.lastDate)}
              {bestLine(r) && ` · ${bestLine(r)}`}
            </span>
          </button>
        ))}
      </div>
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
  const m: Metric = metric ?? (weighted ? 'top' : timed ? 'time' : 'reps');

  if (!sessions) return <div className="screen muted center">Loading…</div>;
  const name = history[history.length - 1]?.entry.name ?? exerciseKey;
  const bests = bestsOf(history);

  const points: ChartPoint[] = history
    .map((p) => {
      const st = entryStats(p.entry);
      const v = { top: st.topWeight, e1rm: st.bestE1rm, volume: st.volume || undefined, reps: st.maxReps, time: st.maxDuration }[m];
      return v === undefined ? null : { date: p.date, value: v };
    })
    .filter((p): p is ChartPoint => p !== null);

  const fmt = (v: number) =>
    m === 'time' ? formatDuration(v) : m === 'reps' ? `${v} reps` : `${formatKg(Math.round(v * 10) / 10)} kg`;

  const options: { value: Metric; label: string }[] = weighted
    ? [
        { value: 'top', label: 'Heaviest' },
        { value: 'e1rm', label: 'Est. 1RM' },
        { value: 'volume', label: 'Volume' },
      ]
    : timed
      ? [{ value: 'time', label: 'Longest' }]
      : [{ value: 'reps', label: 'Most reps' }];

  const today = todayKey();

  return (
    <div className="screen">
      <header className="screen-head">
        <button type="button" className="link-btn" onClick={() => go('/progress')}>
          ‹ Progress
        </button>
      </header>
      <h1 className="page-title">{name}</h1>
      {history.length === 0 ? (
        <div className="empty">No logged sets for this exercise.</div>
      ) : (
        <>
          <div className="tiles">
            {weighted && <Tile label="Heaviest" value={`${formatKg(bests.topWeight)} kg`} />}
            {weighted && bests.bestE1rm && <Tile label="Est. 1RM" value={`${formatKg(Math.round(bests.bestE1rm * 10) / 10)} kg`} />}
            {weighted && bests.maxVolume && <Tile label="Best volume" value={`${formatKg(Math.round(bests.maxVolume))} kg`} />}
            {!weighted && timed && <Tile label="Longest" value={formatDuration(bests.maxDuration)} />}
            {!weighted && !timed && <Tile label="Most reps" value={String(bests.maxReps ?? '–')} />}
            <Tile label="Sessions" value={String(history.length)} />
          </div>
          {options.length > 1 && <Segmented value={m} onChange={setMetric} options={options} />}
          <div className="card">
            <LineChart points={points} format={fmt} />
          </div>
          {weighted && <p className="muted small-note">Weights are totals: per-side entries count both sides plus the bar.</p>}
          <h2 className="list-heading">History</h2>
          <div className="list">
            {[...history].reverse().map((p) => (
              <button
                key={p.date + p.entry.id}
                type="button"
                className="list-item"
                onClick={() => go(p.date === today ? '/' : '/day/' + p.date)}
              >
                <span className="list-title">{formatDateShort(p.date)}</span>
                <span>{setSummary(p.entry)}</span>
                {p.entry.rpe && <span className="muted">RPE {p.entry.rpe}</span>}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="tile">
      <span className="muted">{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
