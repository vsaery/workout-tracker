import { useSyncExternalStore } from 'react';
import { db } from './db';
import { flushAllSaves } from './hooks';
import { InstanceCoordinator, type InstanceState } from './lib/instance';

/** This window's claim on storage (see src/lib/instance.ts). */
export const instance = new InstanceCoordinator({
  channel: typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('workout-tracker-instance'),
  db,
  flush: flushAllSaves,
  isVisible: () => document.visibilityState === 'visible',
  onVisibilityChange: (cb) => document.addEventListener('visibilitychange', cb),
});

export function useInstanceState(): InstanceState {
  return useSyncExternalStore(instance.subscribe, instance.getState);
}

/** Runs `fn` once this window is using storage (now, or when it next becomes active). */
export function whenActive(fn: () => void): void {
  if (instance.getState() === 'active') return fn();
  const off = instance.subscribe(() => {
    if (instance.getState() !== 'active') return;
    off();
    fn();
  });
}
