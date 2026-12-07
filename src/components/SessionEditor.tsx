import { useMemo, useState, type ReactNode } from 'react';
import { Activity, ArrowRight, Bike, Check, ChevronDown, ChevronUp, Footprints, Plus, Timer, Trophy } from 'lucide-react';
import { addToBests, isSetFilled, normalizeName, prSets, setSummary, type Bests, type HistoryPoint, type LibraryItem } from '../lib/calc';
import { bodyProgress, cardioDone, entryProgress, isEntryComplete, type Progress } from '../lib/insights';
import { newId } from '../lib/ids';
import type { CardioEntry, Session, SessionBody, StrengthEntry, WarmupExercise } from '../types';
import { CardioCard, cardioSummary, cardioTitle } from './CardioCard';
import { Sheet } from './Sheet';
import { StrengthCard } from './StrengthCard';
import { WarmupRow } from './WarmupRow';

type WithId = { id: string };
export type SectionId = 'warmup' | 'workout' | 'core';
/** Which item is expanded: an item id, 'warmup' for the warm-up group, null for none, undefined for automatic. */
export type OpenState = string | null | undefined;

const replace = <T extends WithId>(list: T[], item: T) => list.map((x) => (x.id === item.id ? item : x));
const remove = <T extends WithId>(list: T[], id: string) => list.filter((x) => x.id !== id);
const move = <T extends WithId>(list: T[], id: string, dir: -1 | 1) => {
  const i = list.findIndex((x) => x.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return list;
  const copy = [...list];
  [copy[i], copy[j]] = [copy[j], copy[i]];
  return copy;
};

function actionsFor<T extends WithId>(list: T[], item: T, update: (l: T[]) => void, confirmRemove?: () => boolean) {
  const i = list.indexOf(item);
  return {
    onMoveUp: i > 0 ? () => update(move(list, item.id, -1)) : undefined,
    onMoveDown: i < list.length - 1 ? () => update(move(list, item.id, 1)) : undefined,
    onRemove: () => {
      if (!confirmRemove || confirmRemove()) update(remove(list, item.id));
    },
  };
}

const newCardio = (): CardioEntry => ({ id: newId(), machine: 'treadmill', done: false });
const newWarmup = (): WarmupExercise => ({ id: newId(), name: '', done: false });
export const newStrength = (): StrengthEntry => ({
  id: newId(),
  name: '',
  weightMode: 'total',
  measure: 'reps',
  sets: [{ id: newId(), done: false }],
});

const strengthAll = (b: SessionBody) => [...b.workout.exercises, ...b.cooldown.core];

/** The expanded item: the chosen one, or by default the first exercise not yet finished. */
export function resolveOpen(b: SessionBody, open: OpenState): string | null {
  if (open !== undefined) return open;
  return strengthAll(b).find((e) => !isEntryComplete(e))?.id ?? null;
}

export function sectionOf(b: SessionBody, id: string | null): SectionId | null {
  if (!id) return null;
  if (id === 'warmup' || b.warmup.cardio.some((x) => x.id === id) || b.warmup.exercises.some((x) => x.id === id)) return 'warmup';
  if (b.workout.exercises.some((x) => x.id === id)) return 'workout';
  return 'core';
}

/** Item to open when jumping to a section. */
export function firstInSection(b: SessionBody, s: SectionId): string | null {
  if (s === 'warmup') return 'warmup';
  const list = s === 'workout' ? b.workout.exercises : b.cooldown.core;
  const pick = list.find((e) => !isEntryComplete(e)) ?? list[0];
  return pick?.id ?? (s === 'core' ? b.cooldown.cardio[0]?.id ?? null : null);
}

const fraction = (p: Progress) => (p.total ? `${p.done}/${p.total}` : '–');

/** Pinned section progress (Warm up / Workout / Core); tap to jump. */
export function Stepper({ body, openId, onJump }: { body: SessionBody; openId: string | null; onJump: (s: SectionId) => void }) {
  const p = bodyProgress(body);
  const current = sectionOf(body, openId);
  const ex = body.workout.exercises;
  const idx = ex.findIndex((e) => e.id === openId);
  const workoutLabel =
    idx >= 0 ? `${idx + 1}/${ex.length} · ${fraction(entryProgress(ex[idx]))} sets` : p.workout.total ? `${fraction(p.workout)} sets` : '–';
  const steps: { id: SectionId; title: string; label: string; prog: Progress }[] = [
    { id: 'warmup', title: 'Warm up', label: fraction(p.warmup), prog: p.warmup },
    { id: 'workout', title: 'Workout', label: workoutLabel, prog: p.workout },
    { id: 'core', title: 'Core', label: fraction(p.core), prog: p.core },
  ];
  return (
    <nav className="stepper" aria-label="Sections">
      {steps.map((s) => {
        const done = s.prog.total > 0 && s.prog.done === s.prog.total;
        return (
          <button key={s.id} type="button" className={'step' + (current === s.id ? ' on' : '') + (done ? ' done' : '')} onClick={() => onJump(s.id)}>
            <b>{s.title}</b>
            <span>{s.label}</span>
            <i className="bar" style={{ width: s.prog.total ? `${(100 * s.prog.done) / s.prog.total}%` : 0 }} />
          </button>
        );
      })}
    </nav>
  );
}

const RPE_HINT: Record<number, string> = { 1: 'very easy', 5: 'easy', 6: '4+ left', 7: '3 left', 8: '2 left', 9: '1 left', 10: 'max' };

function Row({ badge, done, title, sub, end, onClick, label }: { badge: ReactNode; done?: boolean; title: string; sub: string; end?: ReactNode; onClick: () => void; label: string }) {
  return (
    <button type="button" className="li" onClick={onClick} aria-label={label}>
      <span className={'badge-no' + (done ? ' done' : '')}>{done ? <Check size={16} /> : badge}</span>
      <span className="grow">
        <span className="li-title" style={{ display: 'block' }}>
          {title}
        </span>
        <span className="li-sub num-font" style={{ display: 'block' }}>
          {sub}
        </span>
      </span>
      {end}
    </button>
  );
}

function AddRow({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="li add" onClick={onClick}>
      <Plus size={16} />
      {label}
    </button>
  );
}

/** Renders items in order: open ones as full cards, runs of closed ones grouped in a flat card. */
function Stack({ items, footer }: { items: { id: string; open: boolean; row: ReactNode; card: ReactNode }[]; footer?: ReactNode }) {
  const out: ReactNode[] = [];
  let rows: ReactNode[] = [];
  const flush = (key: string) => {
    if (rows.length) out.push(<div key={key} className="card flat">{rows}</div>);
    rows = [];
  };
  for (const it of items) {
    if (it.open) {
      flush('g' + it.id);
      out.push(<div key={it.id}>{it.card}</div>);
    } else rows.push(<div key={it.id}>{it.row}</div>);
  }
  if (footer) rows.push(<div key="footer">{footer}</div>);
  flush('g-end');
  return <>{out}</>;
}

export function SessionEditor({
  body,
  onChange,
  library,
  date,
  sessions,
  tracking = true,
  open,
  onOpen,
  notesPlaceholder = 'Add a note for today',
}: {
  body: SessionBody;
  onChange: (b: SessionBody) => void;
  library: LibraryItem[];
  /** Session date: enables "last time" and PRs against earlier days. */
  date?: string;
  sessions?: Session[];
  /** Day mode (✓, RPE, last time). False in the routine editor. */
  tracking?: boolean;
  open: OpenState;
  onOpen: (o: OpenState) => void;
  notesPlaceholder?: string;
}) {
  const [focusId, setFocusId] = useState<string | null>(null);
  const [rpeFor, setRpeFor] = useState<string | null>(null);
  const openId = resolveOpen(body, open);
  // Suggest only names not already on this day.
  const pickLibrary = useMemo(() => {
    const onDay = new Set([...body.warmup.exercises, ...body.workout.exercises, ...body.cooldown.core].map((e) => normalizeName(e.name)));
    return library.filter((i) => !onDay.has(i.key));
  }, [library, body]);

  // For every exercise on days before this one (keyed by normalized name): its latest entry and best numbers.
  const history = useMemo(() => {
    const map = new Map<string, { last: HistoryPoint; bests: Bests }>();
    if (!date || !sessions) return map;
    const earlier = sessions.filter((s) => s.date < date).sort((a, b) => a.date.localeCompare(b.date));
    for (const s of earlier) {
      for (const e of strengthAll(s)) {
        if (!e.sets.some(isSetFilled)) continue;
        const k = normalizeName(e.name);
        if (!k) continue;
        const h = map.get(k);
        const last = { date: s.date, entry: e };
        if (h) {
          h.last = last;
          addToBests(h.bests, e);
        } else map.set(k, { last, bests: addToBests({}, e) });
      }
    }
    return map;
  }, [date, sessions]);

  const lastOf = (e: StrengthEntry) => history.get(normalizeName(e.name))?.last;
  const prsOf = (e: StrengthEntry) => {
    const h = history.get(normalizeName(e.name));
    return prSets(e, h?.bests ?? {}, h !== undefined);
  };

  const w = body.warmup;
  const c = body.cooldown;
  const setWarmup = (patch: Partial<SessionBody['warmup']>) => onChange({ ...body, warmup: { ...w, ...patch } });
  const setCooldown = (patch: Partial<SessionBody['cooldown']>) => onChange({ ...body, cooldown: { ...c, ...patch } });
  const setWorkout = (exercises: StrengthEntry[]) => onChange({ ...body, workout: { exercises } });

  const add = <T extends WithId>(item: T, apply: (item: T) => void, openAs: string = item.id) => {
    setFocusId(item.id);
    onOpen(openAs);
    apply(item);
  };
  const toggle = (id: string) => onOpen(openId === id ? null : id);
  const confirmStrength = (e: StrengthEntry) => () =>
    !e.sets.some(isSetFilled) || window.confirm(`Delete ${e.name.trim() || 'this exercise'} and its sets?`);

  const all = strengthAll(body);
  const nextAfter = (id: string) => {
    const i = all.findIndex((e) => e.id === id);
    return all.slice(i + 1).find((e) => !isEntryComplete(e));
  };

  const strengthItem = (e: StrengthEntry, list: StrengthEntry[], update: (l: StrengthEntry[]) => void, section: 'workout' | 'core') => {
    const last = tracking ? lastOf(e) : undefined;
    const prog = entryProgress(e);
    const complete = tracking && isEntryComplete(e);
    const today = setSummary(e);
    const n = all.indexOf(e) + 1;
    return {
      id: e.id,
      open: openId === e.id,
      row: (
        <Row
          label={`${e.name || 'New exercise'}, ${prog.done} of ${prog.total} sets done. Open`}
          badge={e.measure === 'time' ? <Timer size={16} /> : n}
          done={complete}
          title={e.name || 'New exercise'}
          sub={tracking && prog.done === 0 && last ? `Last ${setSummary(last.entry)}` : today || `${prog.total} set${prog.total === 1 ? '' : 's'}`}
          end={tracking ? <span className="li-end muted">{prog.done}/{prog.total}</span> : <ChevronDown size={18} className="muted" />}
          onClick={() => toggle(e.id)}
        />
      ),
      card: (
        <StrengthCard
          entry={e}
          section={section}
          library={pickLibrary}
          tracking={tracking}
          autoFocus={focusId === e.id}
          last={last}
          prs={tracking ? prsOf(e) : undefined}
          onChange={(x) => update(replace(list, x))}
          onAllDone={() => setRpeFor(e.id)}
          onRpe={() => setRpeFor(e.id)}
          {...actionsFor(list, e, update, confirmStrength(e))}
        />
      ),
    };
  };

  const cardioItem = (e: CardioEntry, list: CardioEntry[], update: (l: CardioEntry[]) => void, suffix = '') => ({
    id: e.id,
    open: openId === e.id,
    row: (
      <Row
        label={`${cardioTitle(e)}${suffix}. Open`}
        badge={e.machine === 'bike' ? <Bike size={16} /> : e.machine === 'treadmill' ? <Footprints size={16} /> : <Activity size={16} />}
        done={tracking && cardioDone(e)}
        title={cardioTitle(e) + suffix}
        sub={cardioSummary(e) || 'Tap to log'}
        onClick={() => toggle(e.id)}
      />
    ),
    card: <CardioCard tracking={tracking} entry={e} onChange={(x) => update(replace(list, x))} {...actionsFor(list, e, update)} />,
  });

  // ---- warm-up: one summary row that expands into all its items
  const warmItems = w.cardio.length + w.exercises.length;
  const warmProg = bodyProgress(body).warmup;
  const warmOpen = openId === 'warmup' || sectionOf(body, openId) === 'warmup' || warmItems === 0;
  const warmSub = [
    w.cardio[0] ? [cardioTitle(w.cardio[0]), cardioSummary(w.cardio[0])].filter(Boolean).join(' ') : '',
    w.cardio.length > 1 ? `+${w.cardio.length - 1} cardio` : '',
    w.exercises.length ? `${w.cardio.length ? '+' : ''}${w.exercises.length} exercise${w.exercises.length === 1 ? '' : 's'}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const rpeEntry = all.find((e) => e.id === rpeFor);
  const rpeNext = rpeEntry && nextAfter(rpeEntry.id);
  const closeRpe = (goNext: boolean) => {
    setRpeFor(null);
    if (goNext && rpeEntry) onOpen(rpeNext ? rpeNext.id : null);
  };
  const setRpe = (rpe: number | undefined) => {
    if (!rpeEntry) return;
    const upd = { ...rpeEntry, rpe };
    if (body.workout.exercises.includes(rpeEntry)) setWorkout(replace(body.workout.exercises, upd));
    else setCooldown({ core: replace(c.core, upd) });
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <section className="section-block" id="sec-warmup">
        <h2 className="h2">Warm up</h2>
        {warmOpen ? (
          <>
            {warmItems > 0 && (
              <div className="card flat">
                <Row label="Warm up, collapse" badge={<Footprints size={16} />} done={tracking && warmProg.total > 0 && warmProg.done === warmProg.total} title="Warm up" sub={warmSub} end={<ChevronUp size={18} className="muted" />} onClick={() => onOpen(null)} />
              </div>
            )}
            {w.cardio.map((e) => (
              <CardioCard key={e.id} tracking={tracking} entry={e} onChange={(x) => setWarmup({ cardio: replace(w.cardio, x) })} {...actionsFor(w.cardio, e, (cardio) => setWarmup({ cardio }))} />
            ))}
            {w.exercises.map((e) => (
              <WarmupRow
                key={e.id}
                tracking={tracking}
                entry={e}
                library={pickLibrary}
                autoFocus={focusId === e.id}
                onChange={(x) => setWarmup({ exercises: replace(w.exercises, x) })}
                {...actionsFor(w.exercises, e, (exercises) => setWarmup({ exercises }))}
              />
            ))}
            <div className="card flat">
              <AddRow label="Add cardio" onClick={() => add(newCardio(), (x) => setWarmup({ cardio: [...w.cardio, x] }), 'warmup')} />
              <AddRow label="Add warm-up exercise" onClick={() => add(newWarmup(), (x) => setWarmup({ exercises: [...w.exercises, x] }), 'warmup')} />
            </div>
          </>
        ) : (
          <div className="card flat">
            <Row label="Warm up, open" badge={<Footprints size={16} />} done={tracking && warmProg.total > 0 && warmProg.done === warmProg.total} title="Warm up" sub={warmSub} end={<ChevronDown size={18} className="muted" />} onClick={() => onOpen('warmup')} />
          </div>
        )}
      </section>

      <section className="section-block" id="sec-workout">
        <h2 className="h2">Workout</h2>
        <Stack
          items={body.workout.exercises.map((e) => strengthItem(e, body.workout.exercises, setWorkout, 'workout'))}
          footer={<AddRow label="Add exercise" onClick={() => add(newStrength(), (x) => setWorkout([...body.workout.exercises, x]))} />}
        />
      </section>

      <section className="section-block" id="sec-core">
        <h2 className="h2">Core &amp; cool down</h2>
        <Stack
          items={[
            ...c.core.map((e) => strengthItem(e, c.core, (core) => setCooldown({ core }), 'core')),
            ...c.cardio.map((e) => cardioItem(e, c.cardio, (cardio) => setCooldown({ cardio }), ' cool down')),
          ]}
          footer={
            <>
              <AddRow label="Add core exercise" onClick={() => add(newStrength(), (x) => setCooldown({ core: [...c.core, x] }))} />
              <AddRow label="Add cool-down cardio" onClick={() => add(newCardio(), (x) => setCooldown({ cardio: [...c.cardio, x] }))} />
            </>
          }
        />
      </section>

      <textarea className="notes-box" rows={2} aria-label="Notes" placeholder={notesPlaceholder} value={body.notes} onChange={(e) => onChange({ ...body, notes: e.target.value })} />

      {rpeEntry && (
        <Sheet label="Rate difficulty" onClose={() => closeRpe(false)}>
          <div className="row">
            <div className="grow">
              <div className="ex-name">How hard was it?</div>
              <div className="muted" style={{ fontSize: 13 }}>
                {rpeEntry.name || 'Exercise'}
                {isEntryComplete(rpeEntry) ? ` · all ${rpeEntry.sets.length} sets done` : ''}
              </div>
            </div>
            {prsOf(rpeEntry).size > 0 && (
              <span className="chip pr">
                <Trophy size={14} /> New PR
              </span>
            )}
          </div>
          <div className="rpe-grid" role="radiogroup" aria-label="RPE">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={rpeEntry.rpe === n}
                className={rpeEntry.rpe === n ? 'on' : ''}
                onClick={() => {
                  setRpe(n);
                  closeRpe(true);
                }}
              >
                <b>{n}</b>
                <span>{RPE_HINT[n] ?? ''}</span>
              </button>
            ))}
          </div>
          <div className="btn-row">
            <button type="button" className="btn quiet" onClick={() => closeRpe(true)}>
              Skip
            </button>
            {rpeNext ? (
              <button type="button" className="btn accent" onClick={() => closeRpe(true)}>
                Next: {rpeNext.name || 'next exercise'} <ArrowRight size={16} />
              </button>
            ) : (
              rpeEntry.rpe !== undefined && (
                <button type="button" className="btn quiet" onClick={() => setRpe(undefined)}>
                  Clear RPE
                </button>
              )
            )}
          </div>
        </Sheet>
      )}
    </div>
  );
}
