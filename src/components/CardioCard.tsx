import type { CardioEntry, Machine } from '../types';
import { DurationInput, NumInput, Segmented } from './inputs';
import { ItemMenu, type ItemActions } from './ItemMenu';

export function CardioCard({
  entry,
  onChange,
  ...actions
}: { entry: CardioEntry; onChange: (e: CardioEntry) => void } & ItemActions) {
  const set = (patch: Partial<CardioEntry>) => onChange({ ...entry, ...patch });
  return (
    <div className="card">
      <div className="card-head">
        <Segmented<Machine>
          value={entry.machine}
          onChange={(machine) => set({ machine })}
          options={[
            { value: 'treadmill', label: 'Treadmill' },
            { value: 'bike', label: 'Bike' },
            { value: 'other', label: 'Other' },
          ]}
        />
        <ItemMenu {...actions} />
      </div>
      {entry.machine === 'other' && (
        <input
          className="text-input"
          type="text"
          placeholder="Machine, e.g. Rower"
          value={entry.label ?? ''}
          onChange={(e) => set({ label: e.target.value })}
        />
      )}
      <div className="field-grid">
        <label className="field">
          <span>Time</span>
          <DurationInput label="Time" value={entry.durationSec} onChange={(durationSec) => set({ durationSec })} />
        </label>
        {entry.machine !== 'bike' ? (
          <label className="field">
            <span>Speed km/h</span>
            <NumInput label="Speed km/h" value={entry.speedKmh} onChange={(speedKmh) => set({ speedKmh })} placeholder="–" />
          </label>
        ) : (
          <label className="field">
            <span>Level</span>
            <NumInput label="Level" value={entry.level} onChange={(level) => set({ level })} placeholder="–" />
          </label>
        )}
        {entry.machine === 'treadmill' && (
          <label className="field">
            <span>Incline %</span>
            <NumInput label="Incline %" value={entry.inclinePct} onChange={(inclinePct) => set({ inclinePct })} placeholder="–" />
          </label>
        )}
        {entry.machine === 'bike' && (
          <label className="field">
            <span>Speed km/h</span>
            <NumInput label="Speed km/h" value={entry.speedKmh} onChange={(speedKmh) => set({ speedKmh })} placeholder="–" />
          </label>
        )}
        {entry.machine === 'other' && (
          <label className="field">
            <span>Level</span>
            <NumInput label="Level" value={entry.level} onChange={(level) => set({ level })} placeholder="–" />
          </label>
        )}
      </div>
    </div>
  );
}
