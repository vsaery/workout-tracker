import type { LibraryItem } from '../lib/calc';
import type { WarmupExercise } from '../types';
import { warmupDone } from '../lib/insights';
import { DoneCheck } from './CardioCard';
import { NameInput, NumInput } from './inputs';
import { ItemMenu, type ItemActions } from './ItemMenu';

export function WarmupRow({
  entry,
  onChange,
  library,
  autoFocus,
  tracking,
  ...actions
}: {
  tracking?: boolean;
  entry: WarmupExercise;
  onChange: (e: WarmupExercise) => void;
  library: LibraryItem[];
  autoFocus?: boolean;
} & ItemActions) {
  const set = (patch: Partial<WarmupExercise>) => onChange({ ...entry, ...patch });
  return (
    <article className="card" aria-label={entry.name || 'Warm-up exercise'}>
      <div className="row">
        <NameInput
          value={entry.name}
          onChange={(name) => set({ name })}
          onPick={(i) => set({ name: i.name })}
          library={library}
          section="warmup"
          placeholder="Warm-up exercise"
          autoFocus={autoFocus}
        />
        <ItemMenu {...actions} />
        {tracking && <DoneCheck done={warmupDone(entry)} label={entry.name || 'warm-up exercise'} onToggle={(done) => set({ done })} />}
      </div>
      <div className="field-grid">
        <label className="field">
          <span>Sets</span>
          <span className="cell">
            <NumInput label="Sets" decimal={false} value={entry.sets} onChange={(sets) => set({ sets })} placeholder="–" />
          </span>
        </label>
        <label className="field">
          <span>Reps</span>
          <span className="cell">
            <NumInput label="Reps" decimal={false} value={entry.reps} onChange={(reps) => set({ reps })} placeholder="–" />
          </span>
        </label>
      </div>
    </article>
  );
}
