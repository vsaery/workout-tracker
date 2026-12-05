import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { db } from './db';
import { dailySnapshot } from './lib/snapshots';
// Fonts are bundled (and cached by the service worker), so they work offline. Latin subset only.
import '@fontsource-variable/geist/wght.css';
import '@fontsource-variable/geist-mono/wght.css';
import './styles.css';

// Dev-only handle for inspecting data from the browser console.
if (import.meta.env.DEV) (window as unknown as { db: typeof db }).db = db;

// Ask the browser not to evict our data under storage pressure (granted silently for installed PWAs).
navigator.storage?.persist?.().catch(() => {});

// Daily safety snapshot of all data (kept on the phone, newest 10), a few seconds after start-up.
setTimeout(() => void dailySnapshot(db, __APP_VERSION__), 5000);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
