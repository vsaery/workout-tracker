/**
 * Workout Tracker reminders: a tiny Cloudflare Worker.
 *
 * Stores, per phone: its push subscription, the reminder schedule and (optionally) a few workout
 * facts (last workout date, week streak, next routine). Never sets, weights or notes.
 * Every 5 minutes (cron) it sends the reminders that are due as Web Push notifications.
 *
 * API (JSON, CORS for the app's origins):
 *   POST   /reminders            { subscription, schedule, personalise, context? } → { id, secret }
 *   PUT    /reminders/:id        (Bearer secret) any of the same fields
 *   DELETE /reminders/:id        (Bearer secret)
 *   POST   /reminders/:id/test   (Bearer secret) sends a sample reminder now
 *   GET    /reminders/:id/log    (Bearer secret) recent reminders and what happened to each, newest first
 */
import { composeNotice, type AiBinding, type MessageInput, type ReminderContext } from './messages';
import { CATCH_UP_MIN, dueSlots, isTime, isTimeZone, localParts, LOOKBACK_MIN, type Schedule, type Slot } from './schedule';
import { b64urlEncode, sendPush, type PushResult, type PushSubscriptionJSON, type VapidKeys } from './webpush';

/** The parts of a KV namespace this worker uses. */
export interface KV {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  list(opts: { prefix: string; cursor?: string }): Promise<{ keys: { name: string }[]; list_complete: boolean; cursor?: string }>;
}

export interface Env {
  REMINDERS: KV;
  AI?: AiBinding;
  VAPID_PUBLIC_KEY: string;
  /** Secret (wrangler secret put VAPID_PRIVATE_KEY). */
  VAPID_PRIVATE_KEY: string;
  VAPID_SUBJECT: string;
  /** Comma-separated origins allowed to call the API. */
  ALLOWED_ORIGINS: string;
  AI_MODEL: string;
}

export interface Rec {
  id: string;
  secretHash: string;
  subscription: PushSubscriptionJSON;
  schedule: Schedule;
  personalise: boolean;
  context?: ReminderContext;
  /** Recently sent slot ids (never send one twice). */
  sent: string[];
  /** Recently sent lines (so new ones don't repeat them). */
  recent: string[];
  /** What happened to recent reminders, newest last (shown in the app's Settings). */
  log?: LogEntry[];
  createdAt: number;
  updatedAt: number;
}

/**
 * One reminder's outcome. sent = the push service accepted it (delivery to the phone is up to the push
 * service and the phone); failed = refused (status); trained = skipped, workout already logged;
 * missed = the cron didn't run in time to send it (at = when it was due).
 */
export interface LogEntry {
  at: number;
  kind: Slot['kind'] | 'test';
  gymDate: string;
  outcome: 'sent' | 'failed' | 'trained' | 'missed';
  status?: number;
  title?: string;
  body?: string;
  source?: 'ai' | 'pool';
}

const LOG_SIZE = 30;
const addLog = (rec: Rec, e: LogEntry) => {
  rec.log = [...(rec.log ?? []), e].slice(-LOG_SIZE);
};

/** It's a personal app: a handful of phones at most. Stops strangers filling the store. */
const MAX_RECORDS = 10;
const PUSH_HOSTS = [/(^|\.)fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];
/** How long the push service keeps trying to reach a sleeping or offline phone. */
const TTL: Record<Slot['kind'], number> = { 'gym-30': 1800, 'gym-15': 1200, 'gym-0': 1800, plan: 3600 };
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// ---------- validation ----------

class BadRequest extends Error {}

function check(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new BadRequest(msg);
}

const isB64url = (s: unknown, min: number, max: number): s is string => typeof s === 'string' && s.length >= min && s.length <= max && /^[A-Za-z0-9_-]+$/.test(s);

export function parseSubscription(x: unknown): PushSubscriptionJSON {
  const s = x as PushSubscriptionJSON;
  check(s && typeof s.endpoint === 'string' && s.endpoint.length < 1000, 'subscription.endpoint');
  check(URL.canParse(s.endpoint), 'subscription.endpoint must be a URL');
  const url = new URL(s.endpoint);
  check(url.protocol === 'https:' && PUSH_HOSTS.some((h) => h.test(url.hostname)), 'subscription.endpoint must be a known push service');
  check(isB64url(s.keys?.p256dh, 80, 100) && isB64url(s.keys?.auth, 16, 32), 'subscription.keys');
  return { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } };
}

export function parseSchedule(x: unknown): Schedule {
  const s = x as Schedule;
  check(s && Array.isArray(s.days) && s.days.length <= 7 && s.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6), 'schedule.days');
  check(isTime(s.gymTime), 'schedule.gymTime');
  check(isTime(s.planTime ?? '23:00'), 'schedule.planTime');
  check(isTimeZone(s.tz), 'schedule.tz');
  return { days: [...new Set(s.days)].sort(), gymTime: s.gymTime, plan: !!s.plan, planTime: s.planTime ?? '23:00', tz: s.tz };
}

export function parseContext(x: unknown): ReminderContext | undefined {
  if (x === undefined || x === null) return undefined;
  const c = x as ReminderContext;
  check(typeof c === 'object', 'context');
  check(c.lastWorkoutDate === undefined || /^\d{4}-\d{2}-\d{2}$/.test(c.lastWorkoutDate), 'context.lastWorkoutDate');
  check(c.streakWeeks === undefined || (Number.isInteger(c.streakWeeks) && c.streakWeeks >= 0 && c.streakWeeks < 1000), 'context.streakWeeks');
  check(c.nextRoutine === undefined || (typeof c.nextRoutine === 'string' && c.nextRoutine.length <= 40), 'context.nextRoutine');
  return {
    ...(c.lastWorkoutDate ? { lastWorkoutDate: c.lastWorkoutDate } : {}),
    ...(c.streakWeeks !== undefined ? { streakWeeks: c.streakWeeks } : {}),
    ...(c.nextRoutine?.trim() ? { nextRoutine: c.nextRoutine.trim() } : {}),
    updatedAt: Date.now(),
  };
}

// ---------- helpers ----------

async function sha256(s: string): Promise<string> {
  return b64urlEncode(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));
}

const randomToken = (bytes: number) => b64urlEncode(crypto.getRandomValues(new Uint8Array(bytes)));

const vapidOf = (env: Env): VapidKeys => ({ publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT });

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

/** What the message writer gets for a reminder. */
export function messageInput(rec: Rec, slot: Slot): MessageInput {
  const c = rec.personalise ? rec.context : undefined;
  const weekday = WEEKDAYS[new Date(`${slot.gymDate}T12:00:00Z`).getUTCDay()];
  return {
    kind: slot.kind,
    minutesBefore: slot.minutesBefore,
    weekday,
    ...(c?.nextRoutine ? { routine: c.nextRoutine } : {}),
    ...(c?.streakWeeks !== undefined ? { streakWeeks: c.streakWeeks } : {}),
    ...(c?.lastWorkoutDate && slot.kind !== 'plan' ? { daysSince: daysBetween(c.lastWorkoutDate, slot.gymDate) } : {}),
  };
}

/** Composes and sends one reminder; returns the push result and the line used. */
async function deliver(env: Env, rec: Rec, slot: Slot, fetchPush = sendPush): Promise<{ result: PushResult; title: string; body: string; source: 'ai' | 'pool' }> {
  const notice = await composeNotice(messageInput(rec, slot), rec.recent, env.AI, env.AI_MODEL);
  // Plan reminders open tomorrow's day (pick a routine there); gym ones open Today.
  const url = slot.kind === 'plan' ? `#/day/${slot.gymDate}` : '#/';
  // One notification per reminder (they used to replace each other, which hid the earlier ones).
  const result = await fetchPush(rec.subscription, { title: notice.title, body: notice.body, url, tag: `reminder-${slot.id}` }, vapidOf(env), TTL[slot.kind]);
  return { result, ...notice };
}

// ---------- cron ----------

type CronCounts = { sent: number; skipped: number; removed: number; errors: number };

/** Handles one phone's due reminders. Throws only on storage errors or a broken record. */
async function runRecord(env: Env, name: string, now: Date, push: typeof sendPush, n: CronCounts): Promise<void> {
  const raw = await env.REMINDERS.get(name);
  if (!raw) return;
  const rec = JSON.parse(raw) as Rec;
  const due = dueSlots(now, rec.schedule, LOOKBACK_MIN).filter((s) => !rec.sent.includes(s.id));
  if (!due.length) return;
  for (const slot of due) {
    const slotTime = now.getTime() - slot.lateBy * 60_000;
    const base = { at: now.getTime(), kind: slot.kind, gymDate: slot.gymDate };
    // Too late to be useful (the cron didn't run in time): log it so it doesn't vanish silently,
    // unless it was due before this phone signed up.
    if (slot.lateBy >= CATCH_UP_MIN) {
      rec.sent = [...rec.sent, slot.id].slice(-40);
      if (slotTime >= rec.createdAt) addLog(rec, { ...base, at: slotTime, outcome: 'missed' });
      n.skipped++;
      continue;
    }
    // Already trained that day (the app says so): no nagging.
    if (slot.kind !== 'plan' && rec.personalise && rec.context?.lastWorkoutDate === slot.gymDate) {
      rec.sent = [...rec.sent, slot.id].slice(-40);
      addLog(rec, { ...base, outcome: 'trained' });
      n.skipped++;
      continue;
    }
    let delivered: Awaited<ReturnType<typeof deliver>>;
    try {
      delivered = await deliver(env, rec, slot, push);
    } catch (e) {
      // Network error reaching the push service: not marked as sent, so the next run (within the
      // catch-up window) tries again. Other reminders and phones carry on.
      console.error('push failed', slot.id, e);
      n.errors++;
      continue;
    }
    const { result, title, body, source } = delivered;
    if (result.gone) {
      // The phone unsubscribed or the browser data was cleared: forget it.
      if (await forgetIfSameSubscription(env, name, rec)) n.removed++;
      return;
    }
    rec.sent = [...rec.sent, slot.id].slice(-40);
    addLog(rec, { ...base, outcome: result.ok ? 'sent' : 'failed', status: result.status, title, body, source });
    if (result.ok) {
      n.sent++;
      rec.recent = [...rec.recent, body].slice(-15);
    }
  }
  await saveRunState(env, name, rec);
}

/**
 * Writes what a send changed (sent ids, recent lines, log) onto the freshest copy of the record.
 * Sending takes a few seconds (AI line + push), and the phone may change its settings or turn reminders
 * off meanwhile: its changes win, and a record deleted meanwhile stays deleted.
 */
async function saveRunState(env: Env, name: string, rec: Rec): Promise<void> {
  const raw = await env.REMINDERS.get(name);
  if (!raw) return;
  const fresh = JSON.parse(raw) as Rec;
  await env.REMINDERS.put(name, JSON.stringify({ ...fresh, sent: rec.sent, recent: rec.recent, log: rec.log, updatedAt: Date.now() }));
}

/** Deletes a record whose push subscription is gone, unless the phone sent a new subscription meanwhile. */
async function forgetIfSameSubscription(env: Env, name: string, rec: Rec): Promise<boolean> {
  const raw = await env.REMINDERS.get(name);
  if (!raw) return false;
  if ((JSON.parse(raw) as Rec).subscription.endpoint !== rec.subscription.endpoint) return false;
  await env.REMINDERS.delete(name);
  return true;
}

/**
 * Sends every due reminder. Each phone is handled on its own: one that fails (bad record, storage
 * hiccup) is counted in `errors` and the rest still get theirs. Exported for tests (`push` replaces the real sender).
 */
export async function runCron(env: Env, now: Date, push = sendPush): Promise<CronCounts> {
  const n: CronCounts = { sent: 0, skipped: 0, removed: 0, errors: 0 };
  let cursor: string | undefined;
  do {
    const page = await env.REMINDERS.list({ prefix: 'r:', cursor });
    for (const { name } of page.keys) {
      try {
        await runRecord(env, name, now, push, n);
      } catch (e) {
        console.error('reminder record failed', name, e);
        n.errors++;
      }
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return n;
}

// ---------- HTTP API ----------

function cors(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  const allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim());
  return allowed.includes(origin)
    ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Max-Age': '86400', Vary: 'Origin' }
    : {};
}

const json = (data: unknown, status: number, headers: Record<string, string>) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...headers } });

async function authed(req: Request, env: Env, id: string): Promise<Rec | null> {
  const raw = await env.REMINDERS.get(`r:${id}`);
  if (!raw) return null;
  const rec = JSON.parse(raw) as Rec;
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  return token && (await sha256(token)) === rec.secretHash ? rec : null;
}

export async function handleRequest(req: Request, env: Env, push = sendPush): Promise<Response> {
  const h = cors(req, env);
  if (req.method === 'OPTIONS') return new Response(null, { status: h['Access-Control-Allow-Origin'] ? 204 : 403, headers: h });
  const url = new URL(req.url);
  const parts = url.pathname.split('/').filter(Boolean);
  try {
    if (parts[0] === 'health') return json({ ok: true }, 200, h);
    if (parts[0] !== 'reminders') return json({ error: 'Not found' }, 404, h);

    if (parts.length === 1 && req.method === 'POST') {
      const body = (await req.json()) as Record<string, unknown>;
      const existing = await env.REMINDERS.list({ prefix: 'r:' });
      if (existing.keys.length >= MAX_RECORDS) return json({ error: 'Too many phones registered' }, 429, h);
      const id = randomToken(12);
      const secret = randomToken(24);
      const personalise = !!body.personalise;
      const rec: Rec = {
        id,
        secretHash: await sha256(secret),
        subscription: parseSubscription(body.subscription),
        schedule: parseSchedule(body.schedule),
        personalise,
        ...(personalise ? { context: parseContext(body.context) } : {}),
        sent: [],
        recent: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await env.REMINDERS.put(`r:${id}`, JSON.stringify(rec));
      return json({ id, secret }, 201, h);
    }

    const id = parts[1];
    if (!id || !/^[A-Za-z0-9_-]{8,40}$/.test(id)) return json({ error: 'Not found' }, 404, h);
    // Read the body before the record, so the record is read and written back with no wait in between.
    const body = parts.length === 2 && req.method === 'PUT' ? ((await req.json()) as Record<string, unknown>) : undefined;
    const rec = await authed(req, env, id);
    if (!rec) return json({ error: 'Not found' }, 404, h);

    if (body) {
      if (body.subscription !== undefined) rec.subscription = parseSubscription(body.subscription);
      if (body.schedule !== undefined) rec.schedule = parseSchedule(body.schedule);
      if (body.personalise !== undefined) rec.personalise = !!body.personalise;
      if (!rec.personalise) delete rec.context;
      else if (body.context !== undefined) rec.context = parseContext(body.context);
      rec.updatedAt = Date.now();
      await env.REMINDERS.put(`r:${id}`, JSON.stringify(rec));
      return json({ ok: true }, 200, h);
    }

    if (parts.length === 2 && req.method === 'DELETE') {
      await env.REMINDERS.delete(`r:${id}`);
      return json({ ok: true }, 200, h);
    }

    if (parts.length === 3 && parts[2] === 'test' && req.method === 'POST') {
      const today = localParts(new Date(), rec.schedule.tz).date;
      const slot: Slot = { kind: 'gym-30', gymDate: today, id: `test:${Date.now()}`, minutesBefore: 30, lateBy: 0 };
      const { result, title, body: line, source } = await deliver(env, rec, slot, push);
      if (result.gone) {
        await forgetIfSameSubscription(env, `r:${id}`, rec);
        return json({ error: 'This phone’s notification subscription has expired. Turn reminders off and on again.' }, 410, h);
      }
      addLog(rec, { at: Date.now(), kind: 'test', gymDate: today, outcome: result.ok ? 'sent' : 'failed', status: result.status, title, body: line, source });
      if (result.ok) rec.recent = [...rec.recent, line].slice(-15);
      await saveRunState(env, `r:${id}`, rec);
      if (!result.ok) return json({ error: `Push service answered ${result.status}` }, 502, h);
      return json({ ok: true, title, body: line, source }, 200, h);
    }

    if (parts.length === 3 && parts[2] === 'log' && req.method === 'GET') {
      return json({ log: [...(rec.log ?? [])].reverse(), tz: rec.schedule.tz }, 200, h);
    }

    return json({ error: 'Not found' }, 404, h);
  } catch (e) {
    // BadRequest = failed validation; SyntaxError = the body isn't JSON. Anything else is a bug here, not the phone's fault.
    if (e instanceof BadRequest || e instanceof SyntaxError) return json({ error: `Bad request: ${e.message}` }, 400, h);
    console.error('request failed', req.method, url.pathname, e);
    return json({ error: 'Server error' }, 500, h);
  }
}

export default {
  fetch: (req: Request, env: Env) => handleRequest(req, env),
  scheduled: (_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) => ctx.waitUntil(runCron(env, new Date())),
};

