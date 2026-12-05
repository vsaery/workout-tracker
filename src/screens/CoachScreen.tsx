import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowLeft, CalendarRange, ChartLine, ChevronRight, ClipboardPaste, Copy, MessageCircleQuestion, Send, Settings, Target, UserRound } from 'lucide-react';
import { db, getMeta, setMeta } from '../db';
import { go, useAutosave, useSessions } from '../hooks';
import { bodyHeadline } from '../lib/calc';
import { buildCoachPrompt, EXPERIENCE_LABELS, GOAL_LABELS, parseRoutines, REQUEST_LABELS, type CoachRequest, type ImportedRoutine } from '../lib/coach';
import { PROFILE_KEY } from '../lib/backup';
import { todayKey } from '../lib/dates';
import { NumInput, Segmented } from '../components/inputs';
import { Sheet } from '../components/Sheet';
import type { Experience, Goal, Profile } from '../types';

function Chips<T extends string>({ value, options, onChange }: { value: T | undefined; options: Record<T, string>; onChange: (v: T | undefined) => void }) {
  return (
    <div className="chip-list">
      {(Object.keys(options) as T[]).map((k) => (
        <button key={k} type="button" className={'chip' + (value === k ? ' on' : '')} aria-pressed={value === k} onClick={() => onChange(value === k ? undefined : k)}>
          {options[k]}
        </button>
      ))}
    </div>
  );
}

function NumField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      <span className="cell">{children}</span>
    </label>
  );
}

export function profileSummary(p: Profile): string {
  return [
    p.goal && GOAL_LABELS[p.goal],
    p.experience && EXPERIENCE_LABELS[p.experience],
    p.daysPerWeek && `${p.daysPerWeek}×/wk`,
    p.weightKg && `${p.weightKg} kg`,
  ]
    .filter(Boolean)
    .join(' · ');
}

function ProfileForm({ profile, onChange }: { profile: Profile; onChange: (p: Profile) => void }) {
  const set = (patch: Partial<Profile>) => onChange({ ...profile, ...patch });
  return (
    <>
      <div className="field-grid">
        <NumField label="Age">
          <NumInput label="Age" decimal={false} value={profile.age} onChange={(age) => set({ age })} placeholder="–" />
        </NumField>
        <NumField label="Height cm">
          <NumInput label="Height cm" value={profile.heightCm} onChange={(heightCm) => set({ heightCm })} placeholder="–" />
        </NumField>
        <NumField label="Weight kg">
          <NumInput label="Body weight kg" value={profile.weightKg} onChange={(weightKg) => set({ weightKg })} placeholder="–" />
        </NumField>
      </div>
      <div className="field">
        <span>Sex (optional)</span>
        <Segmented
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
        <NumField label="Days / week">
          <NumInput label="Training days per week" decimal={false} max={7} value={profile.daysPerWeek} onChange={(daysPerWeek) => set({ daysPerWeek })} placeholder="–" />
        </NumField>
        <NumField label="Minutes / session">
          <NumInput label="Minutes per session" decimal={false} value={profile.sessionMinutes} onChange={(sessionMinutes) => set({ sessionMinutes })} placeholder="–" />
        </NumField>
      </div>
      <label className="field">
        <span>Equipment</span>
        <input className="text-input" placeholder="e.g. Full gym, or dumbbells up to 20 kg" value={profile.equipment ?? ''} onChange={(e) => set({ equipment: e.target.value })} />
      </label>
      <label className="field">
        <span>Injuries or limits</span>
        <input className="text-input" placeholder="e.g. Sore left knee, avoid deep lunges" value={profile.injuries ?? ''} onChange={(e) => set({ injuries: e.target.value })} />
      </label>
      <label className="field">
        <span>Anything else</span>
        <textarea rows={2} placeholder="Preferences, sports you play, target lifts…" value={profile.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} />
      </label>
      <p className="small-note">Saved on this phone. Shared only when you tap Open in Claude or Copy.</p>
    </>
  );
}

const REQUEST_ICONS: Record<CoachRequest, ReactNode> = {
  review: <ChartLine size={16} />,
  plan: <CalendarRange size={16} />,
  routine: <Target size={16} />,
  question: <MessageCircleQuestion size={16} />,
};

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
    if (!canShare) return copy();
    try {
      await navigator.share({ text: prompt });
      setStatus('Pick Claude in the share menu. When Claude replies with routines, copy the reply and import it below.');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') await copy();
    }
  };

  return (
    <article className="card">
      <div>
        <div className="ex-name">Ask Claude</div>
        <div className="muted" style={{ fontSize: 13 }}>
          Sends your profile and recent workouts to the Claude app.
        </div>
      </div>
      <div className="prompt-grid">
        {(Object.keys(REQUEST_LABELS) as CoachRequest[]).map((k) => (
          <button key={k} type="button" className={'prompt' + (request === k ? ' on' : '')} aria-pressed={request === k} onClick={() => setRequest(k)}>
            {REQUEST_ICONS[k]}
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
      <div className="field">
        <span>Include last</span>
        <div className="seg">
          {(['4', '8', '12'] as const).map((w) => (
            <button key={w} type="button" className={weeks === w ? 'on' : ''} aria-pressed={weeks === w} onClick={() => setWeeks(w)}>
              {w} wks
            </button>
          ))}
        </div>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="btn accent" disabled={needsQuestion} onClick={share}>
          <Send size={16} /> {canShare ? 'Open in Claude' : 'Copy for Claude'}
        </button>
        {canShare && (
          <button type="button" className="icon-btn" style={{ width: 52, height: 52, borderRadius: 14 }} aria-label="Copy prompt" disabled={needsQuestion} onClick={copy}>
            <Copy size={20} />
          </button>
        )}
      </div>
      {status && (
        <p className="small-note" role="status">
          {status}
        </p>
      )}
      <button type="button" className="link-btn align-center" onClick={() => setShowPreview(!showPreview)}>
        {showPreview ? 'Hide' : 'Preview'} what gets shared
      </button>
      {showPreview && <textarea className="preview" readOnly rows={12} value={prompt} onFocus={(e) => e.currentTarget.select()} />}
    </article>
  );
}

export function CoachScreen() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [editing, setEditing] = useState(false);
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
      <header className="top">
        <div className="top-row">
          <div className="title">
            <span className="eyebrow">Powered by Claude</span>
            <span className="h1">Coach</span>
          </div>
          <button type="button" className="icon-btn" aria-label="Settings and backup" onClick={() => go('/settings')}>
            <Settings size={20} />
          </button>
        </div>
      </header>
      {profile ? (
        <>
          <div className="group">
            <button type="button" className="gi" onClick={() => setEditing(true)}>
              <span className="ic accent">
                <UserRound size={20} />
              </span>
              <span className="grow">
                <span className="li-title" style={{ display: 'block' }}>
                  Your profile
                </span>
                <span className="li-sub" style={{ display: 'block' }}>
                  {profileSummary(profile) || 'Fill this in so Claude can tailor advice to you'}
                </span>
              </span>
              <ChevronRight size={18} className="muted" />
            </button>
          </div>
          <AskCard profile={profile} />
          <div className="group">
            <button type="button" className="gi" onClick={() => go('/coach/import')}>
              <span className="ic">
                <ClipboardPaste size={20} />
              </span>
              <span className="grow">
                <span className="li-title" style={{ display: 'block' }}>
                  Import routines from Claude
                </span>
                <span className="li-sub" style={{ display: 'block' }}>
                  Paste Claude's reply to save its routines
                </span>
              </span>
              <ChevronRight size={18} className="muted" />
            </button>
          </div>
          {editing && (
            <Sheet label="Your profile" onClose={() => setEditing(false)}>
              <div className="ex-name">Your profile</div>
              <ProfileForm profile={profile} onChange={update} />
              <button type="button" className="btn" onClick={() => setEditing(false)}>
                Done
              </button>
            </Sheet>
          )}
        </>
      ) : (
        <div className="muted center">Loading…</div>
      )}
    </div>
  );
}

export function ImportScreen() {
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
      const id = await db.templates.add({ name: r.name, body: r.body, source: 'claude', createdAt: now, updatedAt: now });
      ids.push({ id: id as number, name: r.name });
    }
    setSaved(ids);
    setFound(null);
    setText('');
  };

  return (
    <div className="screen">
      <header className="top">
        <div className="top-row">
          <button type="button" className="icon-btn" aria-label="Back to Coach" onClick={() => go('/coach')}>
            <ArrowLeft size={20} />
          </button>
          <div className="title">
            <span className="eyebrow">Coach</span>
            <span className="h1">Import routines</span>
          </div>
        </div>
      </header>
      <p className="muted">Copy Claude's reply, then paste it here. The routines in it are saved to your Routines.</p>
      <button type="button" className="btn accent" onClick={pasteFromClipboard}>
        <ClipboardPaste size={16} /> Paste from clipboard
      </button>
      <textarea
        rows={5}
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
      {error && <p className="error">{error}</p>}
      {found && (
        <div className="stack">
          <div className="card flat">
            {found.map((r, i) => (
              <div key={i} className="li">
                <span className="grow">
                  <span className="li-title" style={{ display: 'block' }}>
                    {r.name}
                  </span>
                  <span className="li-sub" style={{ display: 'block' }}>
                    {bodyHeadline(r.body)}
                  </span>
                </span>
              </div>
            ))}
          </div>
          <button type="button" className="btn" onClick={save}>
            Save {found.length} routine{found.length === 1 ? '' : 's'}
          </button>
        </div>
      )}
      {saved && (
        <div className="card" role="status">
          <b>Saved to Routines</b>
          {saved.map((s) => (
            <button key={s.id} type="button" className="link-btn align-start" onClick={() => go('/routines/' + s.id)}>
              {s.name} <ChevronRight size={16} />
            </button>
          ))}
          <span className="small-note">Start one from the Today screen, or open it to adjust.</span>
        </div>
      )}
    </div>
  );
}
