/** Which item of a day is open, and the pinned section stepper (Warm up / Workout / Core). */
import { strengthEntries } from '../lib/calc';
import { bodyProgress, entryProgress, isEntryComplete, type Progress } from '../lib/insights';
import type { SessionBody } from '../types';

export type SectionId = 'warmup' | 'workout' | 'core';
/** Which item is expanded: an item id, 'warmup' for the warm-up group, null for none, undefined for automatic. */
export type OpenState = string | null | undefined;
/** The expanded item: the chosen one, or by default the first exercise not yet finished. */
export function resolveOpen(b: SessionBody, open: OpenState): string | null {
  if (open !== undefined) return open;
  return strengthEntries(b).find((e) => !isEntryComplete(e))?.id ?? null;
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
