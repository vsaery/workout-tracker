import type { ReactNode } from 'react';
import { go, useHashRoute } from './hooks';
import { isDateKey, todayKey } from './lib/dates';
import { IconCoach, IconHistory, IconProgress, IconRoutines, IconToday } from './components/icons';
import { CoachScreen } from './screens/CoachScreen';
import { UpdateBanner } from './components/UpdateBanner';
import { DriveAutoBackup } from './components/DriveUI';
import { SessionScreen } from './screens/SessionScreen';
import { HistoryScreen } from './screens/HistoryScreen';
import { ExerciseProgressScreen, ProgressScreen } from './screens/ProgressScreen';
import { RoutineEditScreen, RoutinesScreen } from './screens/RoutinesScreen';
import { SettingsScreen } from './screens/SettingsScreen';

type Tab = 'today' | 'history' | 'progress' | 'routines' | 'coach';

function resolve(route: string): { tab: Tab; screen: ReactNode } {
  const [, first = '', second = ''] = route.split('/');
  switch (first) {
    case 'day':
      if (isDateKey(second) && second !== todayKey()) {
        return { tab: 'history', screen: <SessionScreen key={second} date={second} /> };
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
      return { tab: 'coach', screen: <CoachScreen /> };
    case 'settings':
      // Settings opens from the gear on the Coach screen.
      return { tab: 'coach', screen: <SettingsScreen /> };
  }
  const today = todayKey();
  return { tab: 'today', screen: <SessionScreen key={today} date={today} /> };
}

const TABS: { tab: Tab; label: string; path: string; icon: ReactNode }[] = [
  { tab: 'today', label: 'Today', path: '/', icon: <IconToday /> },
  { tab: 'history', label: 'History', path: '/history', icon: <IconHistory /> },
  { tab: 'progress', label: 'Progress', path: '/progress', icon: <IconProgress /> },
  { tab: 'routines', label: 'Routines', path: '/routines', icon: <IconRoutines /> },
  { tab: 'coach', label: 'Coach', path: '/coach', icon: <IconCoach /> },
];

export default function App() {
  const route = useHashRoute();
  const { tab, screen } = resolve(route);
  return (
    <div className="app">
      <UpdateBanner />
      <DriveAutoBackup />
      <main>{screen}</main>
      <nav className="bottom-nav" aria-label="Main">
        {TABS.map((t) => (
          <button
            key={t.tab}
            type="button"
            className={t.tab === tab ? 'on' : ''}
            aria-current={t.tab === tab ? 'page' : undefined}
            onClick={() => go(t.path)}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
