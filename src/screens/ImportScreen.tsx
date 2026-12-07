import { useState } from 'react';
import { ArrowLeft, ChevronRight, ClipboardPaste } from 'lucide-react';
import { db } from '../db';
import { go } from '../hooks';
import { bodyHeadline } from '../lib/calc';
import { parseRoutines, type ImportedRoutine } from '../lib/coach';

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
                  <span className="li-title">
                    {r.name}
                  </span>
                  <span className="li-sub">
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
