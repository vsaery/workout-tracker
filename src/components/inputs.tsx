import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatKg, suggest, type LibraryItem } from '../lib/calc';
import type { SectionKey } from '../types';

function parseNum(s: string): number | undefined {
  const t = s.replace(',', '.').trim();
  if (t === '' || t === '.') return undefined;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

interface NumInputProps {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  placeholder?: string;
  label: string;
  decimal?: boolean;
  className?: string;
  max?: number;
}

/** Numeric text field: numeric keypad, keeps a draft string so "22." can be typed. */
export function NumInput({ value, onChange, placeholder, label, decimal = true, className, max }: NumInputProps) {
  const [draft, setDraft] = useState(value === undefined ? '' : formatKg(value));
  useEffect(() => {
    if (parseNum(draft) !== value) setDraft(value === undefined ? '' : formatKg(value));
    // Only react to outside changes of value, not to each keystroke in the draft.
  }, [value]);
  return (
    <input
      className={'num ' + (className ?? '')}
      type="text"
      inputMode={decimal ? 'decimal' : 'numeric'}
      enterKeyHint="next"
      autoComplete="off"
      aria-label={label}
      placeholder={placeholder}
      value={draft}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        const raw = decimal ? e.target.value.replace(/[^\d.,]/g, '') : e.target.value.replace(/\D/g, '');
        let n = parseNum(raw);
        if (n !== undefined && max !== undefined && n > max) n = max;
        setDraft(raw);
        onChange(n);
      }}
      onBlur={() => setDraft(value === undefined ? '' : formatKg(value))}
    />
  );
}

/** Minutes + seconds pair stored as total seconds. */
export function DurationInput({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  placeholder?: number;
  label: string;
}) {
  const min = value === undefined ? undefined : Math.floor(value / 60);
  const sec = value === undefined ? undefined : Math.round(value % 60);
  const pMin = placeholder === undefined ? 'min' : String(Math.floor(placeholder / 60));
  const pSec = placeholder === undefined ? 'sec' : String(Math.round(placeholder % 60)).padStart(2, '0');
  const set = (m: number | undefined, s: number | undefined) => {
    if (m === undefined && s === undefined) onChange(undefined);
    else onChange((m ?? 0) * 60 + (s ?? 0));
  };
  return (
    <div className="duration" aria-label={label}>
      <NumInput label={label + ' minutes'} decimal={false} value={min} placeholder={pMin} onChange={(m) => set(m, sec)} />
      <span className="duration-sep">:</span>
      <NumInput label={label + ' seconds'} decimal={false} value={sec} max={59} placeholder={pSec} onChange={(s) => set(min, s)} />
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  small,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  small?: boolean;
}) {
  return (
    <div className={'segmented' + (small ? ' small' : '')} role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={value === o.value ? 'on' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Exercise name with a suggestion list from the library. */
export function NameInput({
  value,
  onChange,
  onPick,
  library,
  section,
  placeholder,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  onPick: (item: LibraryItem) => void;
  library: LibraryItem[];
  section: SectionKey;
  placeholder: string;
  autoFocus?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  const items = open ? suggest(library, value, section) : [];
  return (
    <div className="name-input">
      <input
        ref={ref}
        type="text"
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        autoCapitalize="sentences"
        enterKeyHint="done"
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') ref.current?.blur();
        }}
      />
      {items.length > 0 && (
        <ul className="suggestions" role="listbox">
          {items.map((i) => (
            <li key={i.key}>
              <button
                type="button"
                // mousedown fires before blur, so the pick isn't lost when the input closes the list.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onPick(i);
                  setOpen(false);
                  ref.current?.blur();
                }}
              >
                {i.name}
                {i.count > 0 && <span className="muted"> · {i.count}×</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function IconButton({
  label,
  onClick,
  children,
  className,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button type="button" className={'icon-btn ' + (className ?? '')} aria-label={label} title={label} onClick={onClick}>
      {children}
    </button>
  );
}
