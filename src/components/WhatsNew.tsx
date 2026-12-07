import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useData } from '../data';
import { notesToShow, type Release } from '../lib/whatsNew';
import { Sheet } from './Sheet';

/** Per device, like the theme: the app version whose notes were last shown (or skipped on a fresh install). */
const SEEN_KEY = 'whatsNewSeen';

function readSeen(): string | undefined {
  try {
    return localStorage.getItem(SEEN_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

function markSeen() {
  try {
    localStorage.setItem(SEEN_KEY, __APP_VERSION__);
  } catch {
    /* private mode or storage full: the sheet may show again, which is harmless */
  }
}

/** Release notes in a bottom sheet, newest first. */
export function WhatsNewSheet({ releases, onClose }: { releases: Release[]; onClose: () => void }) {
  return (
    <Sheet label="What's new" onClose={onClose}>
      <div className="row">
        <span className="ic accent">
          <Sparkles size={18} />
        </span>
        <div className="grow">
          <div className="ex-name">What’s new</div>
          <div className="muted" style={{ fontSize: 13 }}>
            Workout Tracker v{__APP_VERSION__}
          </div>
        </div>
      </div>
      <div className="whats-new">
        {releases.map((r) => (
          <section key={r.version}>
            {releases.length > 1 && <h3 className="h2">Version {r.version}</h3>}
            <ul>
              {r.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <button type="button" className="btn accent" onClick={onClose}>
        Got it
      </button>
    </Sheet>
  );
}

/** App-level: after an update, shows what changed since the version last seen on this phone. Once per version. */
export function WhatsNewOnUpdate() {
  const { sessions, templates } = useData();
  const [releases, setReleases] = useState<Release[] | null>(null);

  useEffect(() => {
    // Decide once, when the data has loaded (a phone with workouts but no record is an existing user).
    if (releases !== null || !sessions || !templates) return;
    const notes = notesToShow(readSeen(), __APP_VERSION__, sessions.length > 0 || templates.length > 0);
    if (!notes.length) markSeen();
    setReleases(notes);
  }, [releases, sessions, templates]);

  if (!releases?.length) return null;
  return (
    <WhatsNewSheet
      releases={releases}
      onClose={() => {
        markSeen();
        setReleases([]);
      }}
    />
  );
}
