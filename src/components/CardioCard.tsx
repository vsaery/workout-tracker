import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { cardioDone } from '../lib/insights';
import { formatDuration, formatKg } from '../lib/calc';
import type { CardioEntry, Machine } from '../types';
import { DurationInput, NumInput, Segmented } from './inputs';
import { ItemMenu, type ItemActions } from './ItemMenu';

const MACHINE: Record<Machine, string> = { treadmill: 'Treadmill', bike: 'Bike', other: 'Other' };

export const cardioTitle = (c: CardioEntry) => (c.machine === 'other' ? c.label?.trim() || 'Cardio' : MACHINE[c.machine]);

export function cardioSummary(c: CardioEntry): string {
  return [
    c.durationSec ? formatDuration(c.durationSec) : '',
    c.speedKmh !== undefined ? `${formatKg(c.speedKmh)} km/h` : '',
    c.machine === 'treadmill' && c.inclinePct !== undefined ? `${formatKg(c.inclinePct)}%` : '',
    c.machine !== 'treadmill' && c.level !== undefined ? `level ${formatKg(c.level)}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      <span className="cell">{children}</span>
    </label>
  );
}

/** ✓ for a cardio or warm-up item. */
export function DoneCheck({ done, label, onToggle }: { done: boolean; label: string; onToggle: (done: boolean) => void }) {
  return (
    <button type="button" className={'check sm' + (done ? ' on' : '')} aria-pressed={done} aria-label={done ? `${label} done, tap to undo` : `Mark ${label} done`} onClick={() => onToggle(!done)}>
      <Check size={18} />
    </button>
  );
}

export function CardioCard({
  entry,
  onChange,
  tracking,
  ...actions
}: { entry: CardioEntry; onChange: (e: CardioEntry) => void; tracking?: boolean } & ItemActions) {
  const set = (patch: Partial<CardioEntry>) => onChange({ ...entry, ...patch });
  const speed = (
    <Field label="Speed km/h">
      <NumInput label="Speed km/h" value={entry.speedKmh} onChange={(speedKmh) => set({ speedKmh })} placeholder="–" />
    </Field>
  );
  const level = (
    <Field label="Level">
      <NumInput label="Level" value={entry.level} onChange={(level) => set({ level })} placeholder="–" />
    </Field>
  );
  return (
    <article className="card" aria-label={cardioTitle(entry)}>
      <div className="row">
        <div className="grow">
          <Segmented<Machine>
            value={entry.machine}
            onChange={(machine) => set({ machine })}
            options={[
              { value: 'treadmill', label: 'Treadmill' },
              { value: 'bike', label: 'Bike' },
              { value: 'other', label: 'Other' },
            ]}
          />
        </div>
        <ItemMenu {...actions} />
        {tracking && <DoneCheck done={cardioDone(entry)} label={cardioTitle(entry)} onToggle={(done) => set({ done })} />}
      </div>
      {entry.machine === 'other' && (
        <input className="text-input" type="text" placeholder="Machine, e.g. Rower" value={entry.label ?? ''} onChange={(e) => set({ label: e.target.value })} />
      )}
      <div className="field-grid">
        <Field label="Time">
          <DurationInput label="Time" value={entry.durationSec} onChange={(durationSec) => set({ durationSec })} />
        </Field>
        {entry.machine === 'bike' ? level : speed}
        {entry.machine === 'treadmill' && (
          <Field label="Incline %">
            <NumInput label="Incline %" value={entry.inclinePct} onChange={(inclinePct) => set({ inclinePct })} placeholder="–" />
          </Field>
        )}
        {entry.machine === 'bike' && speed}
        {entry.machine === 'other' && level}
      </div>
    </article>
  );
}
