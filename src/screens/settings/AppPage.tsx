import { useState } from 'react';
import { RefreshCw, Ruler, Smartphone, Sparkles, SunMoon } from 'lucide-react';
import { Segmented } from '../../components/inputs';
import { WhatsNewSheet } from '../../components/WhatsNew';
import { releasesUpTo } from '../../lib/whatsNew';
import { getThemePref, setThemePref, type ThemePref } from '../../lib/theme';
import { Header, Item, PAGES } from './common';

const THEME_LABEL: Record<ThemePref, string> = { system: 'Follows your phone', light: 'Always light', dark: 'Always dark' };

export function AppPage() {
  const [theme, setTheme] = useState<ThemePref>(getThemePref);
  const [updateStatus, setUpdateStatus] = useState<string | null>(null);
  const [openInstall, setOpenInstall] = useState(false);
  const [showNotes, setShowNotes] = useState(false);

  const checkForUpdate = async () => {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (!reg) {
      setUpdateStatus('Works once installed');
      return;
    }
    setUpdateStatus('Checking…');
    try {
      await reg.update();
      setUpdateStatus(reg.waiting || reg.installing ? 'Downloading…' : 'Up to date');
    } catch {
      setUpdateStatus('Offline?');
    }
  };

  return (
    <div className="screen">
      <Header title={PAGES.app} back="/settings" backLabel="Back to Settings" />
      <div className="group">
        <div className="gi theme-row">
          <span className="ic">
            <SunMoon size={20} />
          </span>
          <div className="grow">
            <span className="li-title">
              Theme
            </span>
            <span className="li-sub">
              {THEME_LABEL[theme]}
            </span>
            <Segmented<ThemePref>
              value={theme}
              onChange={(t) => {
                setTheme(t);
                setThemePref(t);
              }}
              options={[
                { value: 'system', label: 'System' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
            />
          </div>
        </div>
        <Item icon={<Ruler size={20} />} title="Units" end={<span className="status">kg · km/h</span>} />
        <Item
          icon={<RefreshCw size={20} />}
          title="Updates"
          sub={`v${__APP_VERSION__} · tap to check`}
          onClick={checkForUpdate}
          end={updateStatus ? <span className={'status' + (updateStatus === 'Up to date' ? ' ok' : '')}>{updateStatus}</span> : undefined}
        />
        <Item icon={<Sparkles size={20} />} title="What’s new" sub="Recent changes to the app" onClick={() => setShowNotes(true)} />
        <Item icon={<Smartphone size={20} />} title="Install on your phone" onClick={() => setOpenInstall(!openInstall)} expanded={openInstall} />
        {openInstall && (
          <div className="gi-body">
            <p className="small-note">
              In Chrome, open the ⋮ menu and choose <b>Install app</b> (or <b>Add to Home screen</b>). It then opens full-screen and works offline. Updates
              download in the background; tap <b>Update</b> on the banner when it appears.
            </p>
          </div>
        )}
      </div>
      {showNotes && <WhatsNewSheet releases={releasesUpTo(__APP_VERSION__)} onClose={() => setShowNotes(false)} />}
    </div>
  );
}
