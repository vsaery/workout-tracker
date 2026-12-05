import { useEffect, useRef, useState } from 'react';
import { db } from '../db';
import { go, useAutosave, useLibrary, useSessions, useTemplates } from '../hooks';
import { bodyHeadline, cloneBody, emptyBody, isBodyEmpty } from '../lib/calc';
import { todayKey } from '../lib/dates';
import { SessionEditor } from '../components/SessionEditor';
import type { Template } from '../types';

export function RoutinesScreen() {
  const templates = useTemplates();
  const create = async () => {
    const now = Date.now();
    const id = await db.templates.add({ name: 'New routine', body: emptyBody(), createdAt: now, updatedAt: now });
    go('/routines/' + id);
  };
  return (
    <div className="screen">
      <header className="screen-head">
        <h1>Routines</h1>
        <button type="button" className="btn" onClick={create}>
          New
        </button>
      </header>
      <p className="muted intro">
        Routines are saved workouts you can start from on the Today screen. Make one here, or tap “Save as routine” on any
        day.
      </p>
      {templates?.length === 0 && <div className="empty">No routines yet.</div>}
      <div className="list">
        {templates?.map((t) => (
          <button key={t.id} type="button" className="list-item" onClick={() => go('/routines/' + t.id)}>
            <span className="list-title">{t.name}</span>
            <span className="muted">{isBodyEmpty(t.body) ? 'Empty' : bodyHeadline(t.body)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function RoutineEditScreen({ id }: { id: number }) {
  const sessions = useSessions();
  const templates = useTemplates();
  const library = useLibrary(sessions, templates);
  const [tpl, setTpl] = useState<Template | null | undefined>(undefined);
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
        <p>This routine no longer exists.</p>
        <button type="button" className="btn" onClick={() => go('/routines')}>
          Back to routines
        </button>
      </div>
    );

  const update = (t: Template) => {
    setTpl(t);
    schedule(t);
  };

  const startToday = async () => {
    await flush();
    const date = todayKey();
    const existing = await db.sessions.get(date);
    if (existing && !isBodyEmpty(existing) && !window.confirm('Today already has a workout. Replace it with this routine?')) {
      return;
    }
    const now = Date.now();
    await db.sessions.put({ ...cloneBody(tpl.body, { keepNotes: true }), date, createdAt: existing?.createdAt ?? now, updatedAt: now });
    go('/');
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
      <header className="screen-head">
        <button type="button" className="link-btn" onClick={() => go('/routines')}>
          ‹ Routines
        </button>
      </header>
      <input
        className="title-input"
        aria-label="Routine name"
        value={tpl.name}
        onChange={(e) => update({ ...tpl, name: e.target.value })}
      />
      <p className="muted intro">Numbers you enter here pre-fill the day you start from this routine.</p>
      <SessionEditor
        body={tpl.body}
        onChange={(body) => update({ ...tpl, body })}
        library={library}
        notesPlaceholder="Tips for this routine (target RPE, rest times…). Copied to the day you start it."
      />
      <div className="footer-actions">
        <button type="button" className="btn" onClick={startToday}>
          Start today with this
        </button>
        <button type="button" className="btn danger-outline" onClick={remove}>
          Delete routine
        </button>
      </div>
    </div>
  );
}
