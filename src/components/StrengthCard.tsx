import { useState } from 'react';
import { Check, ChevronDown, History, Plus } from 'lucide-react';
import {
  formatDuration,
  formatKg,
  isSetFilled,
  prLabel,
  setIsDone,
  setSummary,
  totalWeight,
  type HistoryPoint,
  type LibraryItem,
  type PRKind,
} from '../lib/calc';
import { formatDateShort } from '../lib/dates';
import { newId } from '../lib/ids';
import type { Measure, SetEntry, StrengthEntry, WeightMode } from '../types';
import { DurationInput, NameInput, NumInput, Segmented } from './inputs';
import { ItemMenu, type ItemActions } from './ItemMenu';
import { Sheet } from './Sheet';

export function weightChipLabel(e: StrengthEntry): string {
  if (e.measure === 'time') return 'Timed';
  if (e.weightMode === 'perSide') return e.baseWeightKg ? `Per side · ${formatKg(e.baseWeightKg)} bar` : 'Per side';
  return 'Total kg';
}

export function StrengthCard({
  entry,
  onChange,
  library,
  section,
  last,
  prs,
  autoFocus,
  tracking,
  onAllDone,
  onRpe,
  ...actions
}: {
  entry: StrengthEntry;
  onChange: (e: StrengthEntry) => void;
  library: LibraryItem[];
  section: 'workout' | 'core';
  last?: HistoryPoint;
  prs?: Map<string, PRKind[]>;
  autoFocus?: boolean;
  /** Day mode: ✓ buttons, RPE and "last time". Off in the routine editor. */
  tracking: boolean;
  onAllDone?: () => void;
  onRpe?: () => void;
} & ItemActions) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const set = (patch: Partial<StrengthEntry>) => onChange({ ...entry, ...patch });

  const perSide = entry.weightMode === 'perSide';
  const isTime = entry.measure === 'time';
  const lastSets = last?.entry.sets.filter(isSetFilled) ?? [];
  const nothingLogged = !entry.sets.some(isSetFilled);
  const weightHead = perSide ? 'kg / side' : 'kg';

  const addSet = () => {
    const prev = entry.sets[entry.sets.length - 1];
    const next: SetEntry = prev
      ? { id: newId(), reps: prev.reps, weightKg: prev.weightKg, durationSec: prev.durationSec, done: false }
      : { id: newId(), done: false };
    set({ sets: [...entry.sets, next] });
  };

  const useLast = () => {
    if (!last) return;
    set({
      weightMode: last.entry.weightMode,
      baseWeightKg: last.entry.baseWeightKg,
      measure: last.entry.measure,
      sets: lastSets.map((s) => ({ id: newId(), reps: s.reps, weightKg: s.weightKg, durationSec: s.durationSec, done: false })),
    });
  };

  /** ✓: logs the set, filling any empty value from last time's placeholder. Tap again to undo. */
  const toggle = (s: SetEntry, ph: SetEntry | undefined) => {
    const done = !setIsDone(s);
    const patch: Partial<SetEntry> = { done };
    if (done && ph) {
      if (s.reps === undefined && ph.reps !== undefined && !isTime) patch.reps = ph.reps;
      if (s.durationSec === undefined && ph.durationSec !== undefined && isTime) patch.durationSec = ph.durationSec;
      if (s.weightKg === undefined && ph.weightKg !== undefined) patch.weightKg = ph.weightKg;
    }
    const sets = entry.sets.map((x) => (x.id === s.id ? { ...x, ...patch } : x));
    onChange({ ...entry, sets });
    if (done && sets.every(setIsDone)) onAllDone?.();
  };

  return (
    <article className="card" aria-label={entry.name || 'New exercise'}>
      <div className="row">
        <NameInput
          value={entry.name}
          onChange={(name) => set({ name })}
          onPick={(i) => set({ name: i.name, weightMode: i.weightMode, measure: i.measure, baseWeightKg: i.baseWeightKg })}
          library={library}
          section={section}
          placeholder={section === 'core' ? 'Core / abs exercise' : 'Exercise name'}
          autoFocus={autoFocus}
        />
        <button type="button" className="chip" onClick={() => setSettingsOpen(true)} aria-label={`Weight settings: ${weightChipLabel(entry)}`}>
          {weightChipLabel(entry)} <ChevronDown size={14} />
        </button>
        <ItemMenu {...actions}>
          {entry.sets.length > 1 && (
            <button type="button" role="menuitem" onClick={() => set({ sets: entry.sets.slice(0, -1) })}>
              Remove last set
            </button>
          )}
        </ItemMenu>
      </div>

      {tracking && last && (
        <div className="last">
          <History size={16} className="muted" />
          <span className="grow">
            <span className="muted">{formatDateShort(last.date)}</span> <span className="num-font">{setSummary(last.entry)}</span>
          </span>
          {nothingLogged && (
            <button type="button" className="btn-ghost" onClick={useLast}>
              Use last
            </button>
          )}
        </div>
      )}

      {entry.sets.length > 0 && (
        <div className={'sets' + (tracking ? '' : ' no-check')}>
          <div className="set-head">
            <span>#</span>
            <span>{isTime ? 'Time' : 'Reps'}</span>
            <span>{weightHead}</span>
            {tracking && <span />}
          </div>
          {entry.sets.map((s, i) => {
            const ph = lastSets[i] ?? lastSets[lastSets.length - 1];
            const done = setIsDone(s);
            const total = totalWeight(entry, s);
            const pr = done ? prs?.get(s.id) : undefined;
            const prTag = pr && (
              <em className="pr-dot" title={prLabel(pr)}>
                PR
              </em>
            );
            return (
              <div className={'set' + (tracking && done ? ' done' : '')} key={s.id}>
                <span className="set-no">{i + 1}</span>
                <label className="cell">
                  {isTime ? (
                    <DurationInput
                      label={`Set ${i + 1} time`}
                      value={s.durationSec}
                      placeholder={ph?.durationSec}
                      onChange={(durationSec) => set({ sets: entry.sets.map((x) => (x.id === s.id ? { ...x, durationSec } : x)) })}
                    />
                  ) : (
                    <NumInput
                      label={`Set ${i + 1} reps`}
                      decimal={false}
                      value={s.reps}
                      placeholder={ph?.reps !== undefined ? String(ph.reps) : '–'}
                      onChange={(reps) => set({ sets: entry.sets.map((x) => (x.id === s.id ? { ...x, reps } : x)) })}
                    />
                  )}
                  {s.weightKg === undefined && !isTime && prTag}
                </label>
                <label className="cell">
                  <NumInput
                    label={`Set ${i + 1} weight ${weightHead}`}
                    value={s.weightKg}
                    placeholder={ph?.weightKg !== undefined ? formatKg(ph.weightKg) : '–'}
                    onChange={(weightKg) => set({ sets: entry.sets.map((x) => (x.id === s.id ? { ...x, weightKg } : x)) })}
                  />
                  {perSide && total !== undefined && <small>= {formatKg(total)} total</small>}
                  {(s.weightKg !== undefined || isTime) && prTag}
                </label>
                {tracking && (
                  <button
                    type="button"
                    className={'check' + (done ? ' on' : '')}
                    aria-label={done ? `Set ${i + 1} logged, tap to undo` : `Log set ${i + 1}`}
                    aria-pressed={done}
                    onClick={() => toggle(s, ph)}
                  >
                    <Check size={20} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="ex-foot" style={tracking ? undefined : { gridTemplateColumns: '1fr' }}>
        <button type="button" className="btn-soft" onClick={addSet}>
          <Plus size={16} /> Add set
        </button>
        {tracking && (
          <button type="button" className="btn-rpe" onClick={onRpe} aria-label={entry.rpe ? `RPE ${entry.rpe}, change` : 'Rate difficulty (RPE)'}>
            <span className="muted" style={{ fontSize: 13 }}>
              RPE
            </span>
            <span className="num-font">{entry.rpe ?? '–'}</span>
          </button>
        )}
      </div>
      {isTime && entry.sets.some((s) => s.durationSec) && (
        <div className="small-note">Total {formatDuration(entry.sets.reduce((a, s) => a + (s.durationSec ?? 0), 0))}</div>
      )}

      {settingsOpen && (
        <Sheet label="Exercise settings" onClose={() => setSettingsOpen(false)}>
          <div className="ex-name">{entry.name || 'Exercise'} settings</div>
          <div className="field">
            <span>Log each set by</span>
            <Segmented<Measure>
              value={entry.measure}
              onChange={(measure) => set({ measure })}
              options={[
                { value: 'reps', label: 'Reps' },
                { value: 'time', label: 'Time (holds)' },
              ]}
            />
          </div>
          {!isTime && (
            <div className="field">
              <span>Weight entered as</span>
              <Segmented<WeightMode>
                value={entry.weightMode}
                onChange={(weightMode) => set({ weightMode })}
                options={[
                  { value: 'total', label: 'Total' },
                  { value: 'perSide', label: 'Per side' },
                ]}
              />
            </div>
          )}
          {perSide && !isTime && (
            <label className="field">
              <span>Bar or machine weight (kg), added to the total</span>
              <span className="cell">
                <NumInput label="Bar or machine base weight, kg" value={entry.baseWeightKg} onChange={(baseWeightKg) => set({ baseWeightKg })} placeholder="0" />
              </span>
            </label>
          )}
          <p className="small-note">Progress and PRs always use the total weight.</p>
          <button type="button" className="btn" onClick={() => setSettingsOpen(false)}>
            Done
          </button>
        </Sheet>
      )}
    </article>
  );
}
