import type { LibraryItem } from '../lib/calc';
import type { WarmupExercise } from '../types';
import { NameInput, NumInput } from './inputs';
import { ItemMenu, type ItemActions } from './ItemMenu';

export function WarmupRow({
  entry,
  onChange,
  library,
  autoFocus,
  ...actions
}: {
  entry: WarmupExercise;
  onChange: (e: WarmupExercise) => void;
  library: LibraryItem[];
  autoFocus?: boolean;
} & ItemActions) {
  const set = (patch: Partial<WarmupExercise>) => onChange({ ...entry, ...patch });
  return (
    <div className="card warmup-row">
      <div className="card-head">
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
      </div>
      <div className="field-grid">
        <label className="field">
          <span>Sets</span>
          <NumInput label="Sets" decimal={false} value={entry.sets} onChange={(sets) => set({ sets })} placeholder="–" />
        </label>
        <label className="field">
          <span>Reps</span>
          <NumInput label="Reps" decimal={false} value={entry.reps} onChange={(reps) => set({ reps })} placeholder="–" />
        </label>
      </div>
    </div>
  );
}
