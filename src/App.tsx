import type { ReactNode } from 'react';
import { CalendarDays, Dumbbell, ListChecks, MonitorSmartphone, Sparkles, TrendingUp } from 'lucide-react';
import { DataProvider } from './data';
import { go, useHashRoute } from './hooks';
import { instance, useInstanceState } from './instance';
import { isDateKey, todayKey } from './lib/dates';
import { CoachScreen } from './screens/CoachScreen';
import { ImportScreen } from './screens/ImportScreen';
import { UpdateBanner } from './components/UpdateBanner';
import { WhatsNewOnUpdate } from './components/WhatsNew';
import { DriveAutoBackup } from './components/DriveUI';
import { ReminderSync } from './components/RemindersUI';
import { SessionScreen } from './screens/SessionScreen';
import { HistoryScreen } from './screens/HistoryScreen';
import { ExerciseProgressScreen, ProgressScreen } from './screens/ProgressScreen';
import { RoutineEditScreen, RoutinesScreen } from './screens/RoutinesScreen';
import { isSettingsPage } from './screens/settings/common';
import { SettingsScreen } from './screens/settings/SettingsScreen';

type Tab = 'today' | 'history' | 'progress' | 'routines' | 'coach';

function resolve(route: string): { tab: Tab; screen: ReactNode } {
  const [, first = '', second = ''] = route.split('/');
  switch (first) {
    case 'day':
      if (isDateKey(second) && second !== todayKey()) {
        // Past days belong to History; planned (future) days to Today.
        return { tab: second < todayKey() ? 'history' : 'today', screen: <SessionScreen key={second} date={second} /> };
      }
      break;
    case 'history':
      return { tab: 'history', screen: <HistoryScreen /> };
    case 'progress':
      return second
        ? { tab: 'progress', screen: <ExerciseProgressScreen exerciseKey={decodeURIComponent(second)} /> }
        : { tab: 'progress', screen: <ProgressScreen /> };
    case 'routines':
      return second && Number.isFinite(Number(second))
        ? { tab: 'routines', screen: <RoutineEditScreen key={second} id={Number(second)} /> }
        : { tab: 'routines', screen: <RoutinesScreen /> };
    case 'coach':
      return { tab: 'coach', screen: second === 'import' ? <ImportScreen /> : <CoachScreen /> };
    case 'settings':
      // Settings opens from the gear on the Coach screen.
      return { tab: 'coach', screen: <SettingsScreen key={second} page={isSettingsPage(second) ? second : undefined} /> };
  }
  const today = todayKey();
  return { tab: 'today', screen: <SessionScreen key={today} date={today} /> };
}

const TABS: { tab: Tab; label: string; path: string; icon: ReactNode }[] = [
  { tab: 'today', label: 'Today', path: '/', icon: <Dumbbell size={20} /> },
  { tab: 'history', label: 'History', path: '/history', icon: <CalendarDays size={20} /> },
  { tab: 'progress', label: 'Progress', path: '/progress', icon: <TrendingUp size={20} /> },
  { tab: 'routines', label: 'Routines', path: '/routines', icon: <ListChecks size={20} /> },
  { tab: 'coach', label: 'Coach', path: '/coach', icon: <Sparkles size={20} /> },
];

/** Shown while another window (installed app or Chrome tab) is using storage. */
function ElsewhereScreen() {
  return (
    <div className="screen elsewhere">
      <MonitorSmartphone size={40} className="muted" />
      <div className="h2-lg">Open in another window</div>
      <p className="muted">
        Workout Tracker is open in another window (the installed app or a Chrome tab). Only one window uses your data at a time, so
        nothing gets stuck or out of date.
      </p>
      <button type="button" className="btn accent" onClick={() => void instance.claim()}>
        Use here
      </button>
    </div>
  );
}

export default function App() {
  const state = useInstanceState();
  if (state === 'elsewhere') return <ElsewhereScreen />;
  // 'starting' lasts milliseconds (opening storage); render nothing rather than flash a screen.
  if (state === 'starting') return null;
  return <ActiveApp />;
}

function ActiveApp() {
  const route = useHashRoute();
  const { tab, screen } = resolve(route);
  return (
    <DataProvider>
      <div className="app">
        <UpdateBanner />
        <DriveAutoBackup />
        <ReminderSync />
        <WhatsNewOnUpdate />
        <main>{screen}</main>
        <nav className="nav" aria-label="Main">
          {TABS.map((t) => (
            <button
              key={t.tab}
              type="button"
              className={t.tab === tab ? 'on' : ''}
              aria-current={t.tab === tab ? 'page' : undefined}
              onClick={() => go(t.path)}
            >
              <span className="pill">{t.icon}</span>
              {t.label}
            </button>
          ))}
        </nav>
      </div>
    </DataProvider>
  );
}
