import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import type { Session, Template } from './types';

interface Data {
  /** All sessions in date order (undefined while loading). */
  sessions?: Session[];
  /** All routines in id order: the order backups use, so fingerprints match. */
  templates?: Template[];
  /** Routines sorted by name, for lists. */
  templatesByName?: Template[];
}

const DataContext = createContext<Data | null>(null);

/**
 * Loads sessions and routines once for the whole app and keeps them live. Every screen and background
 * helper reads them from here instead of running its own whole-table query after each save.
 */
export function DataProvider({ children }: { children: ReactNode }) {
  const sessions = useLiveQuery(() => db.sessions.toArray(), []);
  const templates = useLiveQuery(() => db.templates.toArray(), []);
  const value = useMemo<Data>(
    () => ({
      sessions,
      templates,
      // Same order as an IndexedDB index on name: code-unit order, ties by id (sort is stable).
      templatesByName: templates && [...templates].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)),
    }),
    [sessions, templates],
  );
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): Data {
  const data = useContext(DataContext);
  if (!data) throw new Error('useData() needs a <DataProvider> above it');
  return data;
}
