import type { WorkoutDB } from '../db';
import type { Session } from '../types';
import { TIMED_OUT, withTimeout } from './async';

/** Thrown when browser storage doesn't answer even after reconnecting. */
export class StorageTimeoutError extends Error {
  constructor(step: string) {
    super(`Browser storage didn't answer (${step})`);
    this.name = 'StorageTimeoutError';
  }
}

/**
 * Reads one day. Phone browsers occasionally leave an IndexedDB connection that stops answering;
 * if the read takes longer than `ms`, drop the connection, open a fresh one and try once more.
 * Errors are thrown (not swallowed) so the screen can show what went wrong.
 */
export async function loadSession(db: WorkoutDB, date: string, ms = 2500): Promise<Session | undefined> {
  const first = await withTimeout(db.sessions.get(date), ms, TIMED_OUT);
  if (first !== TIMED_OUT) return first;

  db.close({ disableAutoOpen: false });
  if ((await withTimeout(db.open(), ms * 2, TIMED_OUT)) === TIMED_OUT) throw new StorageTimeoutError('reopen');
  const second = await withTimeout(db.sessions.get(date), ms * 2, TIMED_OUT);
  if (second === TIMED_OUT) throw new StorageTimeoutError('read after reopen');
  return second;
}
