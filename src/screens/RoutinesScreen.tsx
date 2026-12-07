import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Pencil, Play, Plus, Sparkles, Trash2 } from 'lucide-react';
import { db } from '../db';
import { go, useAutosave, useLibrary, useLoggedSessions, useSessions, useTemplates } from '../hooks';
import { cloneBody, emptyBody, isBodyEmpty } from '../lib/calc';
import { formatDateShort, todayKey } from '../lib/dates';
import { exerciseNames, nextRoutine, routineLastDone } from '../lib/insights';
import { SessionEditor } from '../components/SessionEditor';
import type { OpenState } from '../components/Stepper';
import type { Template } from '../types';

/** Copies a routine into today, asking first if today already has a workout. */
async function startToday(tpl: Template) {
  const date = todayKey();
  const existing = await db.sessions.get(date);
  if (existing && !isBodyEmpty(existing) && !window.confirm('Today already has a workout. Replace it with this routine?')) return;
  const now = Date.now();
  await db.sessions.put({ ...cloneBody(tpl.body, { keepNotes: true }), routine: tpl.name, date, createdAt: existing?.createdAt ?? now, updatedAt: now });
  go('/');
}

const count = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function RoutinesScreen() {
  const templates = useTemplates();
  const sessions = useLoggedSessions();
  const next = useMemo(() => nextRoutine(sessions ?? [], templates ?? []), [sessions, templates]);
  const lastDone = useMemo(() => routineLastDone(sessions ?? [], templates ?? []), [sessions, templates]);
  const ordered = [...(templates ?? [])].sort((a, b) => (a === next ? -1 : b === next ? 1 : a.name.localeCompare(b.name)));

  const create = async () => {
    const now = Date.now();
    const id = await db.templates.add({ name: 'New routine', body: emptyBody(), createdAt: now, updatedAt: now });
    go('/routines/' + id);
  };

  return (
    <div className="screen">
      <header className="top">
        <div className="top-row">
          <div className="title">
            <span className="eyebrow">{templates ? `${templates.length} saved` : ' '}</span>
            <span className="h1">Routines</span>
          </div>
          <button type="button" className="icon-btn solid" aria-label="New routine" onClick={create}>
            <Plus size={20} />
          </button>
        </div>
      </header>

      {templates?.length === 0 && (
        <div className="empty">No routines yet. Tap + to make one, save any day from its ⋯ menu, or import one from Claude on the Coach tab.</div>
      )}

      {ordered.map((t) => {
        const names = exerciseNames(t.body);
        const isNext = t === next;
        return (
          <article key={t.id} className="card">
            <div className="row">
              <div className="grow">
                <div className="ex-name">{t.name}</div>
                <div className="muted" style={{ fontSize: 12.5 }}>
                  {[count(names.length, 'exercise'), lastDone.get(t.name) ? `last ${formatDateShort(lastDone.get(t.name)!)}` : 'not done yet', t.source === 'claude' ? 'from Claude' : '']
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
              {isNext && <span className="chip accent">Up next</span>}
              {t.source === 'claude' && (
                <span className="chip">
                  <Sparkles size={14} /> AI
                </span>
              )}
            </div>
            {names.length > 0 && <div className="li-sub wrap">{names.join(' · ')}</div>}
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className={'btn compact' + (isNext ? ' accent' : ' quiet')} onClick={() => void startToday(t)}>
                <Play size={16} /> Start today
              </button>
              <button type="button" className="icon-btn" aria-label={`Edit ${t.name}`} onClick={() => go('/routines/' + t.id)}>
                <Pencil size={18} />
              </button>
            </div>
          </article>
        );
      })}

      {templates && templates.length > 0 && <p className="small-note center">To save any day as a routine, tap ⋯ on Today.</p>}
    </div>
  );
}

export function RoutineEditScreen({ id }: { id: number }) {
  const sessions = useSessions();
  const templates = useTemplates();
  const library = useLibrary(sessions, templates);
  const [tpl, setTpl] = useState<Template | null | undefined>(undefined);
  const [open, setOpen] = useState<OpenState>(undefined);
  const loadedId = useRef<number | null>(null);

  const { schedule, flush } = useAutosave<Template>(async (t) => {
    await db.templates.put({ ...t, updatedAt: Date.now() });
  });

  useEffect(() => {
    if (loadedId.current === id) return;
    loadedId.current = id;
    db.templates.get(id).then((t) => setTpl(t ?? null));
  }, [id]);

  if (tpl === undefined) return <div className="screen muted center">Loading…</div>;
  if (tpl === null)
    return (
      <div className="screen">
        <div className="empty">This routine no longer exists.</div>
        <button type="button" className="btn" onClick={() => go('/routines')}>
          Back to routines
        </button>
      </div>
    );

  const update = (t: Template) => {
    setTpl(t);
    schedule(t);
  };

  const remove = async () => {
    if (!window.confirm(`Delete routine "${tpl.name}"? Logged workouts are not affected.`)) return;
    // Write any pending edit first, so it can't re-create the routine after the delete.
    await flush();
    await db.templates.delete(id);
    go('/routines');
  };

  return (
    <div className="screen">
      <header className="top">
        <div className="top-row">
          <button type="button" className="icon-btn" aria-label="Back to Routines" onClick={() => go('/routines')}>
            <ArrowLeft size={20} />
          </button>
          <div className="title">
            <span className="eyebrow">Routine</span>
            <input className="h1" aria-label="Routine name" value={tpl.name} onChange={(e) => update({ ...tpl, name: e.target.value })} />
          </div>
        </div>
      </header>
      <p className="small-note">Numbers you enter here pre-fill the day you start from this routine.</p>
      <SessionEditor
        body={tpl.body}
        onChange={(body) => update({ ...tpl, body })}
        library={library}
        tracking={false}
        open={open}
        onOpen={setOpen}
        notesPlaceholder="Tips for this routine (target RPE, rest times…). Copied to the day you start it."
      />
      <button
        type="button"
        className="btn accent"
        onClick={async () => {
          await flush();
          await startToday(tpl);
        }}
      >
        <Play size={16} /> Start today with this
      </button>
      <button type="button" className="btn danger" onClick={remove}>
        <Trash2 size={16} /> Delete routine
      </button>
    </div>
  );
}
