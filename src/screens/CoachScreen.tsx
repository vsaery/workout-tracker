import { useEffect, useMemo, useState } from 'react';
import { db, getMeta, setMeta } from '../db';
import { go, useAutosave, useSessions } from '../hooks';
import { bodyHeadline } from '../lib/calc';
import {
  buildCoachPrompt,
  EXPERIENCE_LABELS,
  GOAL_LABELS,
  parseRoutines,
  REQUEST_LABELS,
  type CoachRequest,
  type ImportedRoutine,
} from '../lib/coach';
import { PROFILE_KEY } from '../lib/backup';
import { todayKey } from '../lib/dates';
import { IconSettings } from '../components/icons';
import { NumInput, Segmented } from '../components/inputs';
import type { Experience, Goal, Profile } from '../types';

function Chips<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T | undefined;
  options: Record<T, string>;
  onChange: (v: T | undefined) => void;
}) {
  return (
    <div className="chip-list">
      {(Object.keys(options) as T[]).map((k) => (
        <button
          key={k}
          type="button"
          className={'chip-btn' + (value === k ? ' on' : '')}
          aria-pressed={value === k}
          onClick={() => onChange(value === k ? undefined : k)}
        >
          {options[k]}
        </button>
      ))}
    </div>
  );
}

function ProfileCard({ profile, onChange }: { profile: Profile; onChange: (p: Profile) => void }) {
  const set = (patch: Partial<Profile>) => onChange({ ...profile, ...patch });
  const filled = Object.values(profile).filter((v) => v !== undefined && v !== '').length;
  const [open, setOpen] = useState(filled < 4);
  const summary = [
    profile.goal && GOAL_LABELS[profile.goal],
    profile.experience && profile.experience[0].toUpperCase() + profile.experience.slice(1),
    profile.daysPerWeek && `${profile.daysPerWeek} days/week`,
    profile.weightKg && `${profile.weightKg} kg`,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <section className="card">
      <button type="button" className="card-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <h2>Your profile</h2>
        <span className="link-btn">{open ? 'Done' : 'Edit'}</span>
      </button>
      {!open && <p className="muted profile-summary">{summary || 'Fill this in so Claude can tailor advice to you.'}</p>}
      {open && (
        <div className="profile-form">
          <div className="field-grid">
            <label className="field">
              <span>Age</span>
              <NumInput label="Age" decimal={false} value={profile.age} onChange={(age) => set({ age })} placeholder="–" />
            </label>
            <label className="field">
              <span>Height cm</span>
              <NumInput label="Height cm" value={profile.heightCm} onChange={(heightCm) => set({ heightCm })} placeholder="–" />
            </label>
            <label className="field">
              <span>Weight kg</span>
              <NumInput label="Body weight kg" value={profile.weightKg} onChange={(weightKg) => set({ weightKg })} placeholder="–" />
            </label>
          </div>
          <div className="field">
            <span>Sex (optional)</span>
            <Segmented
              small
              value={profile.sex ?? 'other'}
              onChange={(sex) => set({ sex })}
              options={[
                { value: 'male', label: 'Male' },
                { value: 'female', label: 'Female' },
                { value: 'other', label: 'Prefer not' },
              ]}
            />
          </div>
          <div className="field">
            <span>Main goal</span>
            <Chips<Goal> value={profile.goal} options={GOAL_LABELS} onChange={(goal) => set({ goal })} />
          </div>
          <div className="field">
            <span>Experience</span>
            <Chips<Experience> value={profile.experience} options={EXPERIENCE_LABELS} onChange={(experience) => set({ experience })} />
          </div>
          <div className="field-grid">
            <label className="field">
              <span>Days / week</span>
              <NumInput label="Training days per week" decimal={false} max={7} value={profile.daysPerWeek} onChange={(daysPerWeek) => set({ daysPerWeek })} placeholder="–" />
            </label>
            <label className="field">
              <span>Minutes / session</span>
              <NumInput label="Minutes per session" decimal={false} value={profile.sessionMinutes} onChange={(sessionMinutes) => set({ sessionMinutes })} placeholder="–" />
            </label>
          </div>
          <label className="field">
            <span>Equipment</span>
            <input
              className="text-input"
              placeholder="e.g. Full gym, or dumbbells up to 20 kg"
              value={profile.equipment ?? ''}
              onChange={(e) => set({ equipment: e.target.value })}
            />
          </label>
          <label className="field">
            <span>Injuries or limits</span>
            <input
              className="text-input"
              placeholder="e.g. Sore left knee, avoid deep lunges"
              value={profile.injuries ?? ''}
              onChange={(e) => set({ injuries: e.target.value })}
            />
          </label>
          <label className="field">
            <span>Anything else</span>
            <textarea
              rows={2}
              placeholder="Preferences, sports you play, target lifts…"
              value={profile.notes ?? ''}
              onChange={(e) => set({ notes: e.target.value })}
            />
          </label>
          <p className="muted small-note">Saved on this phone. Shared only when you tap Share or Copy below.</p>
        </div>
      )}
    </section>
  );
}

function AskCard({ profile }: { profile: Profile }) {
  const sessions = useSessions();
  const [request, setRequest] = useState<CoachRequest>('review');
  const [weeks, setWeeks] = useState<'4' | '8' | '12'>('8');
  const [extra, setExtra] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const prompt = useMemo(
    () => buildCoachPrompt(profile, sessions ?? [], { request, weeks: Number(weeks), extra, today: todayKey() }),
    [profile, sessions, request, weeks, extra],
  );
  const needsQuestion = request === 'question' && !extra.trim();
  const canShare = typeof navigator.share === 'function';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setStatus('Copied. Open the Claude app, start a new chat and paste.');
    } catch {
      setShowPreview(true);
      setStatus("Couldn't copy automatically. Select the text below and copy it.");
    }
  };

  const share = async () => {
    try {
      await navigator.share({ text: prompt });
      setStatus('Pick Claude in the share menu. When Claude replies with routines, copy the reply and import it below.');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') await copy();
    }
  };

  return (
    <section className="card">
      <h2>Ask Claude</h2>
      <p className="muted small-note">
        Sends your profile and recent workouts to the Claude app on this phone, ready to send.
      </p>
      <div className="chip-list">
        {(Object.keys(REQUEST_LABELS) as CoachRequest[]).map((k) => (
          <button
            key={k}
            type="button"
            className={'chip-btn' + (request === k ? ' on' : '')}
            aria-pressed={request === k}
            onClick={() => setRequest(k)}
          >
            {REQUEST_LABELS[k]}
          </button>
        ))}
      </div>
      <textarea
        rows={2}
        placeholder={request === 'question' ? 'Your question, e.g. "Why is my bench stuck?"' : 'Anything to add? (optional)'}
        value={extra}
        onChange={(e) => setExtra(e.target.value)}
      />
      <div className="settings-row">
        <span className="muted small-label">Include last</span>
        <Segmented
          small
          value={weeks}
          onChange={setWeeks}
          options={[
            { value: '4', label: '4 weeks' },
            { value: '8', label: '8 weeks' },
            { value: '12', label: '12 weeks' },
          ]}
        />
      </div>
      <div className="btn-row">
        {canShare && (
          <button type="button" className="btn" disabled={needsQuestion} onClick={share}>
            Share to Claude
          </button>
        )}
        <button type="button" className={'btn' + (canShare ? ' secondary' : '')} disabled={needsQuestion} onClick={copy}>
          Copy
        </button>
      </div>
      {status && (
        <p className="small-note" role="status">
          {status}
        </p>
      )}
      <button type="button" className="link-btn align-start" onClick={() => setShowPreview(!showPreview)}>
        {showPreview ? 'Hide' : 'Preview'} what gets shared
      </button>
      {showPreview && <textarea className="preview" readOnly rows={12} value={prompt} onFocus={(e) => e.currentTarget.select()} />}
    </section>
  );
}

function ImportCard() {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<ImportedRoutine[] | null>(null);
  const [saved, setSaved] = useState<{ id: number; name: string }[] | null>(null);

  const read = (t: string) => {
    setSaved(null);
    try {
      setFound(parseRoutines(t));
      setError(null);
    } catch (e) {
      setFound(null);
      setError((e as Error).message);
    }
  };

  const pasteFromClipboard = async () => {
    try {
      const t = await navigator.clipboard.readText();
      setText(t);
      read(t);
    } catch {
      setError('Clipboard access was blocked. Long-press the box below and paste instead.');
    }
  };

  const save = async () => {
    if (!found) return;
    const now = Date.now();
    const ids: { id: number; name: string }[] = [];
    for (const r of found) {
      const id = await db.templates.add({ name: r.name, body: r.body, createdAt: now, updatedAt: now });
      ids.push({ id: id as number, name: r.name });
    }
    setSaved(ids);
    setFound(null);
    setText('');
  };

  return (
    <section className="card">
      <h2>Import routines from Claude</h2>
      <p className="muted small-note">Copy Claude's reply, then paste it here. Routines in it are saved to your Routines.</p>
      <button type="button" className="btn secondary" onClick={pasteFromClipboard}>
        Paste from clipboard
      </button>
      <textarea
        rows={3}
        placeholder="…or paste the reply here"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (e.target.value.trim()) read(e.target.value);
          else {
            setFound(null);
            setError(null);
          }
        }}
      />
      {error && <p className="error small-note">{error}</p>}
      {found && (
        <div className="import-preview">
          {found.map((r, i) => (
            <div key={i} className="import-item">
              <strong>{r.name}</strong>
              <span className="muted">{bodyHeadline(r.body)}</span>
            </div>
          ))}
          <button type="button" className="btn" onClick={save}>
            Save {found.length} routine{found.length === 1 ? '' : 's'}
          </button>
        </div>
      )}
      {saved && (
        <div className="import-preview" role="status">
          <span>Saved to Routines:</span>
          {saved.map((s) => (
            <button key={s.id} type="button" className="link-btn align-start" onClick={() => go('/routines/' + s.id)}>
              {s.name} ›
            </button>
          ))}
          <span className="muted small-note">Start one from the Today screen, or open it to adjust.</span>
        </div>
      )}
    </section>
  );
}

export function CoachScreen() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const { schedule } = useAutosave<Profile>((p) => setMeta(PROFILE_KEY, p));

  useEffect(() => {
    getMeta<Profile>(PROFILE_KEY).then((p) => setProfile(p ?? {}));
  }, []);

  const update = (p: Profile) => {
    setProfile(p);
    schedule(p);
  };

  return (
    <div className="screen">
      <header className="screen-head">
        <h1>Coach</h1>
        <button type="button" className="icon-btn" aria-label="Settings and backup" onClick={() => go('/settings')}>
          <IconSettings />
        </button>
      </header>
      <ol className="steps muted">
        <li>Fill in your profile once.</li>
        <li>Ask Claude: share your training to the Claude app.</li>
        <li>Paste Claude's reply below to import its routines.</li>
      </ol>
      {profile ? (
        <>
          <ProfileCard profile={profile} onChange={update} />
          <AskCard profile={profile} />
          <ImportCard />
        </>
      ) : (
        <div className="muted center">Loading…</div>
      )}
    </div>
  );
}
