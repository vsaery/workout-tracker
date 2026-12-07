import { useEffect, useState } from 'react';
import { Camera, Database, Trash2 } from 'lucide-react';
import { db } from '../../db';
import { listSnapshots, MAX_SNAPSHOTS, restoreSnapshot, takeSnapshot, type Snapshot } from '../../lib/snapshots';
import { Header, Item, Message, PAGES } from './common';

const REASON: Record<Snapshot['reason'], string> = {
  'before-update': 'Before update',
  daily: 'Daily',
  'before-restore': 'Before restore',
  manual: 'Manual',
};

export function DataPage() {
  const [message, setMessage] = useState<string | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [snapVersion, setSnapVersion] = useState(0);
  const [snapshots, setSnapshots] = useState<Awaited<ReturnType<typeof listSnapshots>> | null>(null);

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
  }, []);
  useEffect(() => {
    listSnapshots().then(setSnapshots).catch(() => setSnapshots([]));
  }, [snapVersion]);

  const requestPersist = async () => {
    if (persisted) {
      setMessage('The browser is already keeping your data. This is turned off only by clearing Chrome’s data for the app.');
      return;
    }
    const ok = await navigator.storage?.persist?.();
    setPersisted(!!ok);
    if (!ok) setMessage('Chrome said no for now. It usually agrees once the app is installed and used regularly.');
  };

  const snapshotNow = async () => {
    const snap = await takeSnapshot(db, 'manual', __APP_VERSION__);
    setMessage(snap ? 'Snapshot saved.' : 'Nothing to snapshot yet.');
    setSnapVersion((v) => v + 1);
  };

  const restoreSnap = async (id: number, createdAt: number) => {
    const when = new Date(createdAt).toLocaleString();
    if (!window.confirm(`Restore your data to how it was on ${when}?\n\nYour current data is saved as a snapshot first, so you can undo this.`)) return;
    try {
      await restoreSnapshot(db, id, __APP_VERSION__);
      setMessage(`Restored the snapshot from ${when}.`);
    } catch (e) {
      setMessage((e as Error).message);
    }
    setSnapVersion((v) => v + 1);
  };

  const deleteAll = async () => {
    if (!window.confirm('Delete ALL workouts and routines from this phone?')) return;
    if (!window.confirm('This cannot be undone unless you have a backup. Delete everything?')) return;
    await db.transaction('rw', db.sessions, db.templates, async () => {
      await db.sessions.clear();
      await db.templates.clear();
    });
    setMessage('All data deleted.');
  };

  return (
    <div className="screen">
      <Header title={PAGES.data} back="/settings" backLabel="Back to Settings" />
      <Message text={message} onClose={() => setMessage(null)} />

      <div className="group">
        <button type="button" className="gi" role="switch" aria-checked={!!persisted} onClick={requestPersist}>
          <span className="ic">
            <Database size={20} />
          </span>
          <span className="grow">
            <span className="li-title">
              Keep my data
            </span>
            <span className="li-sub wrap">
              Stop the browser clearing storage when space is low
            </span>
          </span>
          <span className={'toggle' + (persisted ? ' on' : '')} aria-hidden="true" />
        </button>
      </div>

      <section className="section-block">
        <h2 className="h2">Safety snapshots</h2>
        <div className="group">
          <Item icon={<Camera size={20} />} title="Snapshot now" sub={`Daily + before updates · newest ${MAX_SNAPSHOTS} kept`} onClick={snapshotNow} end={<span />} />
          {snapshots && snapshots.length > 0 ? (
            snapshots.map((s) => (
              <div key={s.id} className="gi">
                <span className="grow">
                  <span className="li-title">
                    {new Date(s.createdAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </span>
                  <span className="li-sub">
                    {REASON[s.reason]} · {s.sessions} workouts · v{s.appVersion}
                  </span>
                </span>
                <button type="button" className="link-btn" onClick={() => restoreSnap(s.id!, s.createdAt)}>
                  Restore
                </button>
              </div>
            ))
          ) : (
            <div className="gi-body">
              <p className="small-note">No snapshots yet. One is taken each day you open the app.</p>
            </div>
          )}
        </div>
        <p className="small-note">Copies of all your data kept on this phone. Restoring one saves the current data as a snapshot first.</p>
      </section>

      <div className="group">
        <Item icon={<Trash2 size={20} />} title="Delete all data" danger onClick={deleteAll} end={<span />} />
      </div>
    </div>
  );
}
