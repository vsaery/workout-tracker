import { formatDuration, formatKg, isSetFilled, prLabel, setSummary, totalWeight, type HistoryPoint, type LibraryItem, type PRKind } from '../lib/calc';
import { formatDateShort } from '../lib/dates';
import { newId } from '../lib/ids';
import type { Measure, SetEntry, StrengthEntry, WeightMode } from '../types';
import { IconPlus, IconTrophy, IconX } from './icons';
import { DurationInput, IconButton, NameInput, NumInput, Segmented } from './inputs';
import { ItemMenu, type ItemActions } from './ItemMenu';

const RPE_HINT: Record<number, string> = {
  10: 'Max effort',
  9: '1 rep left',
  8: '2 reps left',
  7: '3 reps left',
  6: '4+ reps left',
};

export function StrengthCard({
  entry,
  onChange,
  library,
  section,
  last,
  prs,
  autoFocus,
  ...actions
}: {
  entry: StrengthEntry;
  onChange: (e: StrengthEntry) => void;
  library: LibraryItem[];
  section: 'workout' | 'core';
  last?: HistoryPoint;
  prs?: Map<string, PRKind[]>;
  autoFocus?: boolean;
} & ItemActions) {
  const set = (patch: Partial<StrengthEntry>) => onChange({ ...entry, ...patch });
  const setSet = (id: string, patch: Partial<SetEntry>) =>
    set({ sets: entry.sets.map((s) => (s.id === id ? { ...s, ...patch } : s)) });

  const addSet = () => {
    const prev = entry.sets[entry.sets.length - 1];
    const next: SetEntry = prev
      ? { id: newId(), reps: prev.reps, weightKg: prev.weightKg, durationSec: prev.durationSec }
      : { id: newId() };
    set({ sets: [...entry.sets, next] });
  };

  const useLast = () => {
    if (!last) return;
    set({
      weightMode: last.entry.weightMode,
      baseWeightKg: last.entry.baseWeightKg,
      measure: last.entry.measure,
      sets: last.entry.sets.filter(isSetFilled).map((s) => ({ ...s, id: newId() })),
    });
  };

  const perSide = entry.weightMode === 'perSide';
  const isTime = entry.measure === 'time';
  const nothingLogged = !entry.sets.some(isSetFilled);
  const lastSets = last?.entry.sets.filter(isSetFilled) ?? [];
  const weightHead = perSide ? 'kg/side' : 'kg';

  return (
    <div className="card strength">
      <div className="card-head">
        <NameInput
          value={entry.name}
          onChange={(name) => set({ name })}
          onPick={(i) =>
            set({ name: i.name, weightMode: i.weightMode, measure: i.measure, baseWeightKg: i.baseWeightKg })
          }
          library={library}
          section={section}
          placeholder={section === 'core' ? 'Core / abs exercise' : 'Exercise'}
          autoFocus={autoFocus}
        />
        <ItemMenu {...actions}>
          <div className="menu-row">
            <span>Log by</span>
            <Segmented<Measure>
              small
              value={entry.measure}
              onChange={(measure) => set({ measure })}
              options={[
                { value: 'reps', label: 'Reps' },
                { value: 'time', label: 'Time' },
              ]}
            />
          </div>
        </ItemMenu>
      </div>

      {last && (
        <div className="last-line">
          <span className="muted">
            Last · {formatDateShort(last.date)}: {setSummary(last.entry)}
            {last.entry.rpe ? ` · RPE ${last.entry.rpe}` : ''}
          </span>
          {nothingLogged && (
            <button type="button" className="link-btn" onClick={useLast}>
              Use last
            </button>
          )}
        </div>
      )}

      <div className="settings-row">
        {!isTime && (
          <Segmented<WeightMode>
            small
            value={entry.weightMode}
            onChange={(weightMode) => set({ weightMode })}
            options={[
              { value: 'total', label: 'Total' },
              { value: 'perSide', label: 'Per side' },
            ]}
          />
        )}
        {perSide && !isTime && (
          <label className="inline-field">
            <span>+ bar</span>
            <NumInput
              label="Bar or machine base weight, kg"
              className="small"
              value={entry.baseWeightKg}
              onChange={(baseWeightKg) => set({ baseWeightKg })}
              placeholder="0"
            />
            <span>kg</span>
          </label>
        )}
        {isTime && <span className="chip">Timed · change in ⋯ menu</span>}
      </div>

      {entry.sets.length > 0 && (
        <div className={'sets' + (isTime ? ' timed' : '')}>
          <div className="set-row set-head">
            <span>Set</span>
            <span>{isTime ? 'Time' : 'Reps'}</span>
            <span>{weightHead}</span>
            <span />
            <span />
          </div>
          {entry.sets.map((s, i) => {
            const ph = lastSets[i] ?? lastSets[lastSets.length - 1];
            const total = totalWeight(entry, s);
            const pr = prs?.get(s.id);
            return (
              <div className="set-row" key={s.id}>
                <span className="set-no">{i + 1}</span>
                {isTime ? (
                  <DurationInput
                    label={`Set ${i + 1} time`}
                    value={s.durationSec}
                    placeholder={ph?.durationSec}
                    onChange={(durationSec) => setSet(s.id, { durationSec })}
                  />
                ) : (
                  <NumInput
                    label={`Set ${i + 1} reps`}
                    decimal={false}
                    value={s.reps}
                    placeholder={ph?.reps !== undefined ? String(ph.reps) : 'reps'}
                    onChange={(reps) => setSet(s.id, { reps })}
                  />
                )}
                <NumInput
                  label={`Set ${i + 1} weight ${weightHead}`}
                  value={s.weightKg}
                  placeholder={ph?.weightKg !== undefined ? formatKg(ph.weightKg) : '–'}
                  onChange={(weightKg) => setSet(s.id, { weightKg })}
                />
                <span className="set-info">
                  {pr ? (
                    <span className="pr" title={prLabel(pr)}>
                      <IconTrophy /> PR
                    </span>
                  ) : perSide && total !== undefined ? (
                    <span className="muted">={formatKg(total)}</span>
                  ) : null}
                </span>
                <IconButton label={`Remove set ${i + 1}`} className="ghost" onClick={() => set({ sets: entry.sets.filter((x) => x.id !== s.id) })}>
                  <IconX size={16} />
                </IconButton>
              </div>
            );
          })}
        </div>
      )}

      <button type="button" className="add-set" onClick={addSet}>
        <IconPlus size={16} /> Add set
      </button>

      <div className="rpe">
        <div className="rpe-label">
          <span>RPE</span>
          <span className="muted">{entry.rpe ? RPE_HINT[entry.rpe] ?? 'Easy' : 'How hard was it?'}</span>
        </div>
        <div className="rpe-buttons">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <button
              type="button"
              key={n}
              className={entry.rpe === n ? 'on' : ''}
              aria-pressed={entry.rpe === n}
              onClick={() => set({ rpe: entry.rpe === n ? undefined : n })}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      {isTime && entry.sets.some((s) => s.durationSec) && (
        <div className="muted small-note">Total {formatDuration(entry.sets.reduce((a, s) => a + (s.durationSec ?? 0), 0))}</div>
      )}
    </div>
  );
}
