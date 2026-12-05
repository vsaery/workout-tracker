import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { WorkoutDB } from '../db';
import { emptyBody } from './calc';
import { loadSession, StorageTimeoutError } from './loadSession';

const fresh = async () => {
  const db = new WorkoutDB('t-load-' + Math.random().toString(36).slice(2));
  await db.sessions.put({ ...emptyBody(), date: '2026-12-05', notes: 'hi', createdAt: 1, updatedAt: 1 });
  return db;
};
const never = () => new Promise<never>(() => {});

describe('loadSession', () => {
  it('reads a day, or undefined for an empty day', async () => {
    const db = await fresh();
    expect((await loadSession(db, '2026-12-05'))?.notes).toBe('hi');
    expect(await loadSession(db, '2026-12-04')).toBeUndefined();
  });

  it('reconnects and retries when a read hangs', async () => {
    const db = await fresh();
    const real = db.sessions.get.bind(db.sessions);
    const get = vi.spyOn(db.sessions, 'get').mockImplementationOnce(never as never).mockImplementation(real as never);
    const close = vi.spyOn(db, 'close');
    expect((await loadSession(db, '2026-12-05', 20))?.notes).toBe('hi');
    expect(close).toHaveBeenCalledOnce();
    expect(get).toHaveBeenCalledTimes(2);
    expect(db.isOpen()).toBe(true);
  });

  it('gives up with a clear error when storage stays silent', async () => {
    const db = await fresh();
    vi.spyOn(db.sessions, 'get').mockImplementation(never as never);
    await expect(loadSession(db, '2026-12-05', 20)).rejects.toBeInstanceOf(StorageTimeoutError);
  });

  it('passes real storage errors through', async () => {
    const db = await fresh();
    vi.spyOn(db.sessions, 'get').mockImplementation((() => Promise.reject(new Error('QuotaExceeded'))) as never);
    await expect(loadSession(db, '2026-12-05', 20)).rejects.toThrow('QuotaExceeded');
  });
});
