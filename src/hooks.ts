import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useData } from './data';
import { buildLibrary, type LibraryItem } from './lib/calc';
import { SEED_EXERCISES } from './lib/seed';
import { todayKey } from './lib/dates';
import { loggedBy } from './lib/insights';
import type { Session, Template } from './types';

export function useHashRoute(): string {
  const read = () => window.location.hash.replace(/^#/, '') || '/';
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => {
      setRoute(read());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function go(path: string) {
  window.location.hash = path;
}

/** All sessions, live (shared app-wide by DataProvider). */
export function useSessions(): Session[] | undefined {
  return useData().sessions;
}

/** Sessions up to today, leaving out days planned ahead: for progress, PRs and the rotation. */
export function useLoggedSessions(): Session[] | undefined {
  const sessions = useData().sessions;
  const today = todayKey();
  return useMemo(() => sessions && loggedBy(sessions, today), [sessions, today]);
}

/** All routines sorted by name, live (shared app-wide by DataProvider). */
export function useTemplates(): Template[] | undefined {
  return useData().templatesByName;
}

export function useLibrary(sessions: Session[] | undefined, templates: Template[] | undefined): LibraryItem[] {
  return useMemo(() => buildLibrary(sessions ?? [], templates ?? [], SEED_EXERCISES), [sessions, templates]);
}

const flushers = new Set<() => Promise<void>>();

/** Writes every pending autosave now. Called before an app update reloads the page. */
export async function flushAllSaves(): Promise<void> {
  await Promise.all([...flushers].map((f) => f()));
}

/**
 * Debounced autosave. `schedule(value)` saves after `delay` ms of quiet;
 * pending saves are flushed when the page is hidden, the component unmounts, or flushAllSaves() runs.
 */
export function useAutosave<T>(save: (value: T) => Promise<void> | void, delay = 400) {
  const pending = useRef<{ value: T } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const saveRef = useRef(save);
  saveRef.current = save;

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const p = pending.current;
    pending.current = null;
    if (p) await saveRef.current(p.value);
  }, []);

  useEffect(() => {
    flushers.add(flush);
    return () => {
      flushers.delete(flush);
    };
  }, [flush]);

  const schedule = useCallback(
    (value: T) => {
      pending.current = { value };
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, delay);
    },
    [delay, flush],
  );

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);

  return { schedule, flush };
}
