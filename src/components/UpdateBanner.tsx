import { useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { db } from '../db';
import { flushAllSaves } from '../hooks';
import { takeSnapshot } from '../lib/snapshots';
import { TIMED_OUT, withTimeout } from '../lib/async';

const HOUR = 60 * 60 * 1000;

/**
 * Registers the service worker and shows "Update ready" when a new version has downloaded.
 * The update is applied only when tapped: pending saves are written and a snapshot of all data is
 * taken (by this, the old, version of the app) before the page reloads into the new version.
 */
export function UpdateBanner() {
  const [busy, setBusy] = useState(false);
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      // Look for new versions hourly and whenever the app comes back to the foreground.
      setInterval(() => void registration.update().catch(() => {}), HOUR);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void registration.update().catch(() => {});
      });
    },
  });

  if (!needRefresh) return null;

  const update = async () => {
    setBusy(true);
    try {
      // Capped: if browser storage stops responding, the update must still go ahead
      // (the daily snapshots and Drive backups remain).
      const done = await withTimeout(
        (async () => {
          await flushAllSaves();
          await takeSnapshot(db, 'before-update', __APP_VERSION__);
        })(),
        8000,
        TIMED_OUT,
      );
      if (done === TIMED_OUT) console.warn('Pre-update snapshot timed out');
    } catch (e) {
      // A failed snapshot must not block the update.
      console.warn('Pre-update snapshot failed', e);
    }
    // If the new version doesn't take over and reload the page, reload anyway.
    window.setTimeout(() => window.location.reload(), 10_000);
    await updateServiceWorker(true);
  };

  return (
    <div className="update-banner" role="status">
      <span>A new version of the app is ready.</span>
      <button type="button" className="link-btn" onClick={() => setNeedRefresh(false)}>
        Later
      </button>
      <button type="button" className="btn small-btn" disabled={busy} onClick={update}>
        {busy ? 'Updating…' : 'Update'}
      </button>
    </div>
  );
}
