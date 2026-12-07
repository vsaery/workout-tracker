import { Fragment, useState, type ReactNode } from 'react';
import { Check, ChevronDown, CornerDownRight, History, Plus, X } from 'lucide-react';
import {
  dropWeight,
  filledDrops,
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
import type { DropEntry, Measure, SetEntry, StrengthEntry, WeightMode } from '../types';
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
      sets: lastSets.map((s) => {
        const drops = filledDrops(s).map((d) => ({ id: newId(), reps: d.reps, weightKg: d.weightKg }));
        return { id: newId(), reps: s.reps, weightKg: s.weightKg, durationSec: s.durationSec, done: false, ...(drops.length ? { drops } : {}) };
      }),
    });
  };

  // Drop sets: "Drop set" adds a lighter step to the set you're on (the first one not ticked, else the last).
  const canDrop = !isTime && entry.sets.length > 0;
  const dropTarget = entry.sets.find((s) => !setIsDone(s)) ?? entry.sets[entry.sets.length - 1];
  const dropTargetNo = dropTarget ? entry.sets.indexOf(dropTarget) + 1 : 0;
  const updateSet = (id: string, patch: (s: SetEntry) => Partial<SetEntry>) =>
    set({ sets: entry.sets.map((x) => (x.id === id ? { ...x, ...patch(x) } : x)) });

  const addDrop = () => {
    if (!dropTarget) return;
    const i = entry.sets.indexOf(dropTarget);
    const drops = dropTarget.drops ?? [];
    // Start from the row above (the set's grey hints count when its boxes are still empty).
    const ph = lastSets[i] ?? lastSets[lastSets.length - 1];
    const prevDrop = drops[drops.length - 1];
    const fromReps = prevDrop ? prevDrop.reps : (dropTarget.reps ?? ph?.reps);
    const fromKg = prevDrop ? prevDrop.weightKg : (dropTarget.weightKg ?? ph?.weightKg);
    // Last time's matching step, if it had one; otherwise the same reps about 25% lighter.
    const lastStep = filledDrops(lastSets[i] ?? ({} as SetEntry))[drops.length];
    const drop: DropEntry = {
      id: newId(),
      reps: lastStep?.reps ?? fromReps,
      weightKg: lastStep?.weightKg ?? dropWeight(fromKg, perSide),
    };
    updateSet(dropTarget.id, () => ({ drops: [...drops, drop] }));
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`[data-drop="${drop.id}"] input`)?.focus());
  };

  const dropRow = (s: SetEntry, i: number, d: DropEntry, k: number, done: boolean): ReactNode => {
    const ph = filledDrops(lastSets[i] ?? ({} as SetEntry))[k];
    const total = totalWeight(entry, d);
    const editDrop = (patch: Partial<DropEntry>) => updateSet(s.id, (x) => ({ drops: (x.drops ?? []).map((y) => (y.id === d.id ? { ...y, ...patch } : y)) }));
    return (
      <div className={'set drop' + (tracking && done ? ' done' : '')} key={d.id} data-drop={d.id}>
        <span className="set-no" aria-hidden="true">
          <CornerDownRight size={16} />
        </span>
        <label className="cell">
          <NumInput
            label={`Set ${i + 1} drop ${k + 1} reps`}
            decimal={false}
            value={d.reps}
            placeholder={ph?.reps !== undefined ? String(ph.reps) : '–'}
            onChange={(reps) => editDrop({ reps })}
          />
        </label>
        <label className="cell">
          <NumInput
            label={`Set ${i + 1} drop ${k + 1} weight ${weightHead}`}
            value={d.weightKg}
            placeholder={ph?.weightKg !== undefined ? formatKg(ph.weightKg) : '–'}
            onChange={(weightKg) => editDrop({ weightKg })}
          />
          {perSide && total !== undefined && <small>= {formatKg(total)} total</small>}
        </label>
        <button
          type="button"
          className="drop-x"
          aria-label={`Remove drop ${k + 1} of set ${i + 1}`}
          onClick={() => updateSet(s.id, (x) => ({ drops: (x.drops ?? []).filter((y) => y.id !== d.id) }))}
        >
          <X size={18} />
        </button>
      </div>
    );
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
        <div className={'sets' + (tracking ? '' : ' no-check') + (!tracking && entry.sets.some((s) => s.drops?.length) ? ' with-drops' : '')}>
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
              <Fragment key={s.id}>
              <div className={'set' + (tracking && done ? ' done' : '')}>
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
              {!isTime && s.drops?.map((d, k) => dropRow(s, i, d, k, done))}
              </Fragment>
            );
          })}
        </div>
      )}

      <div className={'ex-foot' + (canDrop ? ' with-drop' : '') + (tracking ? '' : ' no-rpe')}>
        <button type="button" className="btn-soft" onClick={addSet}>
          <Plus size={16} /> Add set
        </button>
        {canDrop && (
          <button type="button" className="btn-soft quiet" onClick={addDrop} aria-label={`Add a drop to set ${dropTargetNo}`}>
            <CornerDownRight size={16} /> Drop set
          </button>
        )}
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
