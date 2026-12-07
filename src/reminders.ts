/** Reminder actions: notification permission, push subscription and the reminder service API. */
import { useLiveQuery } from 'dexie-react-hooks';
import { REMINDERS_API_URL, VAPID_PUBLIC_KEY } from './config';
import { db, getMeta, setMeta } from './db';
import { withTimeout, TIMED_OUT } from './lib/async';
import {
  contextKey,
  DEFAULT_REMINDERS,
  phoneTimeZone,
  PLAN_TIME,
  reminderContext,
  REMINDERS_KEY,
  type ReminderSettings,
  type ReminderState,
} from './lib/reminders';
import { todayKey } from './lib/dates';

export const remindersAvailable = () =>
  !!REMINDERS_API_URL && !!VAPID_PUBLIC_KEY && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export function useReminderState(): ReminderState | undefined {
  return useLiveQuery(async () => ({ ...DEFAULT_REMINDERS, ...((await getMeta<ReminderState>(REMINDERS_KEY)) ?? {}) }), []);
}

async function getState(): Promise<ReminderState> {
  return { ...DEFAULT_REMINDERS, ...((await getMeta<ReminderState>(REMINDERS_KEY)) ?? {}) };
}

const save = (s: ReminderState) => setMeta(REMINDERS_KEY, s);

class ServiceError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function api<T>(method: string, path: string, body?: unknown, secret?: string): Promise<T> {
  const res = await fetch(REMINDERS_API_URL.replace(/\/$/, '') + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(secret ? { Authorization: `Bearer ${secret}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ServiceError(data.error || `Reminder service error ${res.status}`, res.status);
  return data;
}

function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64url.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** This phone's push subscription (created if needed; `fresh` replaces one the push service dropped). */
async function subscription(fresh = false): Promise<PushSubscriptionJSON> {
  const reg = await withTimeout(navigator.serviceWorker.ready, 8000, TIMED_OUT);
  if (reg === TIMED_OUT) throw new Error('The app’s offline helper isn’t running yet. Reload the app and try again.');
  const old = await reg.pushManager.getSubscription();
  if (old && fresh) await old.unsubscribe().catch(() => false);
  const sub = old && !fresh ? old : await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) });
  return sub.toJSON();
}

const schedulePayload = (s: ReminderSettings) => ({ days: s.days, gymTime: s.gymTime, plan: s.plan, planTime: PLAN_TIME, tz: phoneTimeZone() });

async function currentContext() {
  const [sessions, templates] = await Promise.all([db.sessions.toArray(), db.templates.toArray()]);
  return reminderContext(sessions, templates, todayKey());
}

/** Turns reminders on (asks for notification permission) or saves new settings. */
export async function saveReminders(settings: ReminderSettings, opts: { fresh?: boolean } = {}): Promise<void> {
  const prev = await getState();
  const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (permission !== 'granted') {
    throw new Error('Notifications are blocked for this app. Allow them in Android Settings → Apps → Workouts → Notifications, then try again.');
  }
  let sub = await subscription(opts.fresh);
  const context = settings.personalise ? await currentContext() : undefined;
  const body = () => ({ subscription: sub, schedule: schedulePayload(settings), personalise: settings.personalise, ...(context ? { context } : {}) });
  let { id, secret } = prev;
  if (id && secret && opts.fresh) {
    await api('DELETE', `/reminders/${id}`, undefined, secret).catch(() => {});
    id = secret = undefined;
  }
  if (id && secret) {
    try {
      await api('PUT', `/reminders/${id}`, body(), secret);
    } catch (e) {
      // The service dropped this phone (its push subscription expired): subscribe afresh and register again.
      if (!(e instanceof ServiceError && e.status === 404)) throw e;
      id = secret = undefined;
      sub = await subscription(true);
    }
  }
  if (!id || !secret) ({ id, secret } = await api<{ id: string; secret: string }>('POST', '/reminders', body()));
  await save({
    ...prev,
    ...settings,
    enabled: true,
    id,
    secret,
    endpoint: sub.endpoint,
    contextKey: context ? contextKey(context) : undefined,
    contextSentAt: context ? Date.now() : undefined,
  });
}

/** Turns reminders off: removes this phone from the service and drops the push subscription. */
export async function disableReminders(): Promise<void> {
  const prev = await getState();
  if (prev.id && prev.secret) await api('DELETE', `/reminders/${prev.id}`, undefined, prev.secret).catch(() => {});
  const reg = await withTimeout(navigator.serviceWorker.ready, 3000, TIMED_OUT);
  if (reg !== TIMED_OUT) await (await reg.pushManager.getSubscription())?.unsubscribe().catch(() => false);
  await save({ ...prev, enabled: false, id: undefined, secret: undefined, endpoint: undefined, contextKey: undefined, contextSentAt: undefined });
}

/** Sends a sample reminder now; returns its text. */
export async function sendTestReminder(): Promise<{ title: string; body: string; source: 'ai' | 'pool' }> {
  type Sent = { title: string; body: string; source: 'ai' | 'pool' };
  const s = await getState();
  if (!s.id || !s.secret) throw new Error('Turn reminders on first.');
  try {
    return await api<Sent>('POST', `/reminders/${s.id}/test`, {}, s.secret);
  } catch (e) {
    // The push service dropped this phone's subscription: make a new one and try once more.
    if (!(e instanceof ServiceError && (e.status === 410 || e.status === 404))) throw e;
    await saveReminders(settingsOf(s), { fresh: true });
    const again = await getState();
    return api<Sent>('POST', `/reminders/${again.id}/test`, {}, again.secret);
  }
}

/** One reminder the service handled (see worker/src/index.ts LogEntry). */
export interface ReminderLogEntry {
  at: number;
  kind: 'gym-30' | 'gym-15' | 'gym-0' | 'plan' | 'test';
  gymDate: string;
  outcome: 'sent' | 'failed' | 'trained' | 'missed';
  status?: number;
  title?: string;
  body?: string;
  source?: 'ai' | 'pool';
}

/** Recent reminders and what happened to each, newest first. */
export async function fetchReminderLog(): Promise<ReminderLogEntry[]> {
  const s = await getState();
  if (!s.id || !s.secret) return [];
  return (await api<{ log: ReminderLogEntry[] }>('GET', `/reminders/${s.id}/log`, undefined, s.secret)).log;
}

const settingsOf = (s: ReminderState): ReminderSettings => ({ days: s.days, gymTime: s.gymTime, plan: s.plan, personalise: s.personalise });

/**
 * Keeps the service's workout facts (and push subscription) current. Cheap: only sends when the facts
 * changed or every 12 hours, and silently waits for the next try when offline.
 */
export async function syncReminderContext(): Promise<void> {
  const s = await getState();
  if (!remindersAvailable() || !s.enabled || !s.id || !s.secret) return;
  const sub = Notification.permission === 'granted' ? await subscription().catch(() => undefined) : undefined;
  const context = s.personalise ? await currentContext() : undefined;
  const key = context ? contextKey(context) : undefined;
  const subChanged = !!sub && sub.endpoint !== s.endpoint;
  const stale = !s.contextSentAt || Date.now() - s.contextSentAt > 12 * 3600_000;
  if (!subChanged && (!context || (key === s.contextKey && !stale))) return;
  try {
    await api('PUT', `/reminders/${s.id}`, { ...(subChanged ? { subscription: sub } : {}), ...(context ? { context } : {}) }, s.secret);
    await save({ ...s, ...(subChanged ? { endpoint: sub!.endpoint } : {}), ...(context ? { contextKey: key, contextSentAt: Date.now() } : {}) });
  } catch (e) {
    // The service dropped this phone (expired subscription): register again without asking.
    if (e instanceof ServiceError && e.status === 404 && Notification.permission === 'granted') {
      await saveReminders(settingsOf(s), { fresh: true }).catch(() => {});
    }
    /* otherwise offline or service down: next sync retries */
  }
}
