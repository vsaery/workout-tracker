import { useMemo, useState, type ReactNode } from 'react';
import {
  bestsOf,
  isSetFilled,
  normalizeName,
  prSets,
  type HistoryPoint,
  type LibraryItem,
} from '../lib/calc';
import { newId } from '../lib/ids';
import type { CardioEntry, Session, SessionBody, StrengthEntry, WarmupExercise } from '../types';
import { CardioCard } from './CardioCard';
import { IconChevron, IconPlus } from './icons';
import { StrengthCard } from './StrengthCard';
import { WarmupRow } from './WarmupRow';

type WithId = { id: string };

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

/** Move/remove callbacks for item at index i of a list. */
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

const newCardio = (): CardioEntry => ({ id: newId(), machine: 'treadmill' });
const newWarmup = (): WarmupExercise => ({ id: newId(), name: '' });
const newStrength = (measure: 'reps' | 'time' = 'reps'): StrengthEntry => ({
  id: newId(),
  name: '',
  weightMode: 'total',
  measure,
  sets: [{ id: newId() }],
});

const strengthHasData = (e: StrengthEntry) => e.name.trim() !== '' || e.sets.some(isSetFilled);

export function Section({
  title,
  summary,
  children,
  defaultOpen = true,
}: {
  title: string;
  summary?: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="section">
      <button type="button" className="section-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <h2>{title}</h2>
        {summary && <span className="muted">{summary}</span>}
        <IconChevron dir={open ? 'up' : 'down'} />
      </button>
      {open && <div className="section-body">{children}</div>}
    </section>
  );
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="add-btn" onClick={onClick}>
      <IconPlus /> {label}
    </button>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function SessionEditor({
  body,
  onChange,
  library,
  date,
  sessions,
  showNotes = true,
  notesPlaceholder = 'How did it feel? Anything to remember next time?',
}: {
  body: SessionBody;
  onChange: (b: SessionBody) => void;
  library: LibraryItem[];
  /** Session date: enables "last time" and PRs against earlier days. */
  date?: string;
  sessions?: Session[];
  showNotes?: boolean;
  notesPlaceholder?: string;
}) {
  const [focusId, setFocusId] = useState<string | null>(null);

  // History of every exercise on days before this one, keyed by normalized name.
  const history = useMemo(() => {
    const map = new Map<string, HistoryPoint[]>();
    if (!date || !sessions) return map;
    const earlier = sessions.filter((s) => s.date < date).sort((a, b) => a.date.localeCompare(b.date));
    for (const s of earlier) {
      for (const e of [...s.workout.exercises, ...s.cooldown.core]) {
        if (!e.sets.some(isSetFilled)) continue;
        const k = normalizeName(e.name);
        if (!k) continue;
        map.set(k, [...(map.get(k) ?? []), { date: s.date, entry: e }]);
      }
    }
    return map;
  }, [date, sessions]);

  const strengthExtras = (e: StrengthEntry) => {
    if (!date) return {};
    const h = history.get(normalizeName(e.name)) ?? [];
    return { last: h[h.length - 1], prs: prSets(e, bestsOf(h), h.length > 0) };
  };

  const confirmStrength = (e: StrengthEntry) => () =>
    !e.sets.some(isSetFilled) || window.confirm(`Delete ${e.name.trim() || 'this exercise'} and its sets?`);

  const w = body.warmup;
  const c = body.cooldown;
  const setWarmup = (patch: Partial<SessionBody['warmup']>) => onChange({ ...body, warmup: { ...w, ...patch } });
  const setCooldown = (patch: Partial<SessionBody['cooldown']>) => onChange({ ...body, cooldown: { ...c, ...patch } });
  const setWorkout = (exercises: StrengthEntry[]) => onChange({ ...body, workout: { exercises } });

  const add = <T extends WithId>(item: T, apply: (item: T) => void) => {
    setFocusId(item.id);
    apply(item);
  };

  const warmCount = w.cardio.length + w.exercises.length;
  const workCount = body.workout.exercises.filter(strengthHasData).length;
  const coolCount = c.core.length + c.cardio.length;

  return (
    <div className="editor">
      <Section title="Warm up" summary={warmCount ? plural(warmCount, 'item') : undefined}>
        {w.cardio.map((e) => (
          <CardioCard
            key={e.id}
            entry={e}
            onChange={(x) => setWarmup({ cardio: replace(w.cardio, x) })}
            {...actionsFor(w.cardio, e, (cardio) => setWarmup({ cardio }))}
          />
        ))}
        {w.exercises.map((e) => (
          <WarmupRow
            key={e.id}
            entry={e}
            library={library}
            autoFocus={focusId === e.id}
            onChange={(x) => setWarmup({ exercises: replace(w.exercises, x) })}
            {...actionsFor(w.exercises, e, (exercises) => setWarmup({ exercises }))}
          />
        ))}
        <div className="add-row">
          <AddButton label="Cardio" onClick={() => add(newCardio(), (x) => setWarmup({ cardio: [...w.cardio, x] }))} />
          <AddButton
            label="Exercise"
            onClick={() => add(newWarmup(), (x) => setWarmup({ exercises: [...w.exercises, x] }))}
          />
        </div>
      </Section>

      <Section title="Workout" summary={workCount ? plural(workCount, 'exercise') : undefined}>
        {body.workout.exercises.map((e) => (
          <StrengthCard
            key={e.id}
            entry={e}
            section="workout"
            library={library}
            autoFocus={focusId === e.id}
            onChange={(x) => setWorkout(replace(body.workout.exercises, x))}
            {...strengthExtras(e)}
            {...actionsFor(body.workout.exercises, e, setWorkout, confirmStrength(e))}
          />
        ))}
        <div className="add-row">
          <AddButton
            label="Exercise"
            onClick={() => add(newStrength(), (x) => setWorkout([...body.workout.exercises, x]))}
          />
        </div>
      </Section>

      <Section title="Core / Abs / Cool down" summary={coolCount ? plural(coolCount, 'item') : undefined}>
        {c.core.map((e) => (
          <StrengthCard
            key={e.id}
            entry={e}
            section="core"
            library={library}
            autoFocus={focusId === e.id}
            onChange={(x) => setCooldown({ core: replace(c.core, x) })}
            {...strengthExtras(e)}
            {...actionsFor(c.core, e, (core) => setCooldown({ core }), confirmStrength(e))}
          />
        ))}
        {c.cardio.map((e) => (
          <CardioCard
            key={e.id}
            entry={e}
            onChange={(x) => setCooldown({ cardio: replace(c.cardio, x) })}
            {...actionsFor(c.cardio, e, (cardio) => setCooldown({ cardio }))}
          />
        ))}
        <div className="add-row">
          <AddButton label="Core exercise" onClick={() => add(newStrength(), (x) => setCooldown({ core: [...c.core, x] }))} />
          <AddButton label="Cardio" onClick={() => add(newCardio(), (x) => setCooldown({ cardio: [...c.cardio, x] }))} />
        </div>
      </Section>

      {showNotes && (
        <section className="section notes">
          <label>
            <h2>Notes</h2>
            <textarea
              rows={3}
              placeholder={notesPlaceholder}
              value={body.notes}
              onChange={(e) => onChange({ ...body, notes: e.target.value })}
            />
          </label>
        </section>
      )}
    </div>
  );
}
