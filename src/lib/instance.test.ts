import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkoutDB } from '../db';
import { emptyBody } from './calc';
import { InstanceCoordinator } from './instance';

const opened: BroadcastChannel[] = [];
afterEach(() => opened.splice(0).forEach((c) => c.close()));

/** One app window: its own connection to the shared database and its own channel. */
function makeWindow(dbName: string, channelName: string, visible = true) {
  const db = new WorkoutDB(dbName);
  const channel = new BroadcastChannel(channelName);
  opened.push(channel);
  let onVis: () => void = () => {};
  const win = {
    db,
    visible,
    flush: vi.fn(async () => {}),
    show() {
      win.visible = true;
      onVis();
    },
    coord: undefined as unknown as InstanceCoordinator,
  };
  win.coord = new InstanceCoordinator({
    channel: channel as never,
    db,
    flush: win.flush,
    isVisible: () => win.visible,
    onVisibilityChange: (cb) => (onVis = cb),
    timeoutMs: 500,
  });
  return win;
}

const until = async (cond: () => boolean) => {
  for (let i = 0; i < 100 && !cond(); i++) await new Promise((r) => setTimeout(r, 10));
  expect(cond()).toBe(true);
};
const names = () => {
  const t = Math.random().toString(36).slice(2);
  return ['t-inst-' + t, 'c-inst-' + t] as const;
};

describe('InstanceCoordinator', () => {
  it('a visible window becomes active; a hidden one waits', async () => {
    const [d, c] = names();
    const a = makeWindow(d, c, true);
    const b = makeWindow(d, c, false);
    a.coord.start();
    b.coord.start();
    await until(() => a.coord.getState() === 'active');
    await until(() => b.coord.getState() === 'elsewhere'); // heard A's claim; never opened storage
    expect(b.db.isOpen()).toBe(false);
    expect(b.flush).not.toHaveBeenCalled();
  });

  it('bringing another window to the front hands storage over and back', async () => {
    const [d, c] = names();
    const a = makeWindow(d, c, true);
    const b = makeWindow(d, c, false);
    a.coord.start();
    b.coord.start();
    await until(() => a.coord.getState() === 'active');
    await a.db.sessions.put({ ...emptyBody(), date: '2026-12-04', notes: 'from A', createdAt: 1, updatedAt: 1 });

    b.show();
    await until(() => a.coord.getState() === 'elsewhere');
    expect(b.coord.getState()).toBe('active');
    expect(a.flush).toHaveBeenCalled(); // pending saves written before letting go
    expect(a.db.isOpen()).toBe(false);
    await expect(a.db.sessions.get('2026-12-04')).rejects.toThrow(); // no stray reads while away
    expect((await b.db.sessions.get('2026-12-04'))?.notes).toBe('from A');

    await a.coord.claim(); // "Use here"
    await until(() => b.coord.getState() === 'elsewhere');
    expect(a.coord.getState()).toBe('active');
    expect((await a.db.sessions.get('2026-12-04'))?.notes).toBe('from A');
  });

  it('without BroadcastChannel it just runs', () => {
    const db = new WorkoutDB(names()[0]);
    const coord = new InstanceCoordinator({ channel: null, db, flush: async () => {}, isVisible: () => false, onVisibilityChange: () => {} });
    coord.start();
    expect(coord.getState()).toBe('active');
  });
});
