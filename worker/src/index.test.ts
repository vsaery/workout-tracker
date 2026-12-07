import { describe, expect, it, vi } from 'vitest';
import { handleRequest, runCron, type Env, type KV, type Rec } from './index';
import type { PushResult } from './webpush';

function memoryKV(): KV & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get: async (k) => data.get(k) ?? null,
    put: async (k, v) => void data.set(k, v),
    delete: async (k) => void data.delete(k),
    list: async ({ prefix }) => ({ keys: [...data.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }),
  };
}

const ORIGIN = 'https://vsaery.github.io';
const makeEnv = (ai?: Env['AI']): Env & { REMINDERS: ReturnType<typeof memoryKV> } => ({
  REMINDERS: memoryKV(),
  AI: ai,
  VAPID_PUBLIC_KEY: 'pub',
  VAPID_PRIVATE_KEY: 'priv',
  VAPID_SUBJECT: 'https://vsaery.github.io/workout-tracker/',
  ALLOWED_ORIGINS: `${ORIGIN},http://localhost:5173`,
  AI_MODEL: 'test-model',
});

const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc123', keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) } };
// Mon/Wed/Fri at 18:30 in India (UTC+5:30).
const schedule = { days: [1, 3, 5], gymTime: '18:30', plan: true, planTime: '23:00', tz: 'Asia/Kolkata' };

const ok = (): PushResult => ({ ok: true, status: 201, gone: false });

function call(env: Env, method: string, path: string, body?: unknown, secret?: string, push = vi.fn(async () => ok())) {
  const req = new Request(`https://reminders.example.workers.dev${path}`, {
    method,
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...(secret ? { Authorization: `Bearer ${secret}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return handleRequest(req, env, push);
}

async function register(env: Env, extra: Record<string, unknown> = {}) {
  const res = await call(env, 'POST', '/reminders', { subscription, schedule, personalise: true, context: { lastWorkoutDate: '2026-12-04', streakWeeks: 4, nextRoutine: 'Leg day' }, ...extra });
  expect(res.status).toBe(201);
  return (await res.json()) as { id: string; secret: string };
}

const rec = (env: ReturnType<typeof makeEnv>, id: string) => JSON.parse(env.REMINDERS.data.get(`r:${id}`)!) as Rec;

describe('API', () => {
  it('registers a phone and only lets its secret change it', async () => {
    const env = makeEnv();
    const { id, secret } = await register(env);
    expect(rec(env, id).secretHash).not.toContain(secret); // only a hash is stored
    expect((await call(env, 'PUT', `/reminders/${id}`, { schedule: { ...schedule, gymTime: '07:00' } }, 'wrong')).status).toBe(404);
    expect((await call(env, 'PUT', `/reminders/${id}`, { schedule: { ...schedule, gymTime: '07:00' } }, secret)).status).toBe(200);
    expect(rec(env, id).schedule.gymTime).toBe('07:00');
  });

  it('drops workout facts when personalising is turned off', async () => {
    const env = makeEnv();
    const { id, secret } = await register(env);
    expect(rec(env, id).context?.nextRoutine).toBe('Leg day');
    await call(env, 'PUT', `/reminders/${id}`, { personalise: false }, secret);
    expect(rec(env, id).context).toBeUndefined();
  });

  it('rejects bad input and unknown push hosts', async () => {
    const env = makeEnv();
    const bad = [
      { subscription: { ...subscription, endpoint: 'https://evil.example.com/x' }, schedule },
      { subscription, schedule: { ...schedule, gymTime: '25:00' } },
      { subscription, schedule: { ...schedule, tz: 'Nowhere/Land' } },
      { subscription, schedule: { ...schedule, days: [9] } },
    ];
    for (const b of bad) expect((await call(env, 'POST', '/reminders', b)).status).toBe(400);
    expect(env.REMINDERS.data.size).toBe(0);
  });

  it('answers CORS preflight only for the app', async () => {
    const env = makeEnv();
    const pre = (origin: string) => handleRequest(new Request('https://x.dev/reminders', { method: 'OPTIONS', headers: { Origin: origin } }), env);
    expect((await pre(ORIGIN)).headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect((await pre('https://evil.example.com')).status).toBe(403);
  });

  it('sends a test reminder with a fresh AI line', async () => {
    const env = makeEnv({ run: vi.fn(async () => ({ response: 'Leg day is calling. Answer it.' })) });
    const { id, secret } = await register(env);
    const push = vi.fn(async () => ok());
    const res = await call(env, 'POST', `/reminders/${id}/test`, {}, secret, push);
    expect(await res.json()).toMatchObject({ ok: true, title: 'Leg day in 30 min', body: 'Leg day is calling. Answer it.', source: 'ai' });
    expect(push).toHaveBeenCalledOnce();
  });
});

describe('cron', () => {
  it('sends each reminder once, at the right local time', async () => {
    const env = makeEnv();
    const { id } = await register(env);
    const push = vi.fn(async () => ok());
    // Monday 7 Dec 2026, 18:00 IST = 12:30Z → the 30-minute reminder.
    expect(await runCron(env, new Date('2026-12-07T12:30:00Z'), push)).toEqual({ sent: 1, skipped: 0, removed: 0, errors: 0 });
    const [, payload, , ttl] = push.mock.calls[0] as unknown as [unknown, { title: string; body: string; url: string }, unknown, number];
    expect(payload.title).toBe('Leg day in 30 min');
    expect(payload.url).toBe('#/');
    expect(ttl).toBe(1800);
    // Same window again (cron overlap): not sent twice.
    expect((await runCron(env, new Date('2026-12-07T12:32:00Z'), push)).sent).toBe(0);
    expect(rec(env, id).recent).toHaveLength(1);
  });

  it('does not nag once today’s workout is logged', async () => {
    const env = makeEnv();
    const { id, secret } = await register(env);
    await call(env, 'PUT', `/reminders/${id}`, { context: { lastWorkoutDate: '2026-12-07', streakWeeks: 5, nextRoutine: 'Push day' } }, secret);
    // Signed up after the 30-minute reminder was due: that one is neither sent nor logged as missed.
    env.REMINDERS.data.set(`r:${id}`, JSON.stringify({ ...rec(env, id), createdAt: Date.parse('2026-12-07T12:40:00Z') }));
    expect(await runCron(env, new Date('2026-12-07T12:46:00Z'), vi.fn(async () => ok()))).toMatchObject({ sent: 0, removed: 0 });
    expect((rec(env, id).log ?? []).map((e) => `${e.kind}:${e.outcome}`)).toEqual(['gym-15:trained']);
  });

  it('sends the plan reminder at 23:00 before a gym day, linking to tomorrow', async () => {
    const env = makeEnv();
    await register(env);
    const push = vi.fn(async () => ok());
    expect((await runCron(env, new Date('2026-12-08T17:30:00Z'), push)).sent).toBe(1); // Tue 23:00 IST
    const payload = (push.mock.calls[0] as unknown as [unknown, { title: string; url: string }])[1];
    expect(payload).toMatchObject({ title: 'Plan tomorrow', url: '#/day/2026-12-09' });
  });

  it('catches up after a late cron run, logs missed reminders, and shows each as its own notification', async () => {
    const env = makeEnv();
    const { id, secret } = await register(env);
    const r = rec(env, id);
    env.REMINDERS.data.set(`r:${id}`, JSON.stringify({ ...r, createdAt: Date.parse('2026-12-07T00:00:00Z') }));
    const push = vi.fn(async () => ok());
    // No cron run between 18:00 and 18:17 IST: the 30-minute reminder is too late to send, the 15-minute one goes out.
    expect(await runCron(env, new Date('2026-12-07T12:47:00Z'), push)).toEqual({ sent: 1, skipped: 1, removed: 0, errors: 0 });
    const payload = (push.mock.calls[0] as unknown as [unknown, { title: string; tag: string }])[1];
    expect(payload.title).toBe('Leg day in 15 min');
    // Each reminder is its own notification instead of replacing the previous one.
    expect(payload.tag).toBe('reminder-2026-12-07:gym-15');
    await runCron(env, new Date('2026-12-07T13:08:00Z'), push); // 18:38: the "go" reminder, 8 minutes late
    expect(push).toHaveBeenCalledTimes(2);
    expect((await runCron(env, new Date('2026-12-07T13:12:00Z'), push)).sent).toBe(0); // not again

    const res = await call(env, 'GET', `/reminders/${id}/log`, undefined, secret);
    const { log } = (await res.json()) as { log: { at: number; kind: string; outcome: string; title?: string; status?: number }[] };
    expect(log.map((e) => `${e.kind}:${e.outcome}`)).toEqual(['gym-0:sent', 'gym-15:sent', 'gym-30:missed']);
    expect(log[1]).toMatchObject({ title: 'Leg day in 15 min', status: 201 });
    expect(new Date(log[2].at).toISOString()).toBe('2026-12-07T12:30:00.000Z'); // when it was due
    expect((await call(env, 'GET', `/reminders/${id}/log`, undefined, 'wrong')).status).toBe(404);
  });

  it('logs refused pushes and skipped (already trained) reminders', async () => {
    const env = makeEnv();
    const { id, secret } = await register(env);
    await runCron(env, new Date('2026-12-07T12:30:00Z'), vi.fn(async () => ({ ok: false, status: 403, gone: false })));
    await call(env, 'PUT', `/reminders/${id}`, { context: { lastWorkoutDate: '2026-12-07' } }, secret);
    await runCron(env, new Date('2026-12-07T12:45:00Z'), vi.fn(async () => ok()));
    expect((rec(env, id).log ?? []).map((e) => `${e.kind}:${e.outcome}:${e.status ?? ''}`)).toEqual(['gym-30:failed:403', 'gym-15:trained:']);
  });

  it('keeps going when one phone fails, and retries a push that hit a network error', async () => {
    const env = makeEnv();
    env.REMINDERS.data.set('r:broken', '{not json');
    const a = await register(env);
    const b = await register(env);
    let calls = 0;
    // The first phone's push throws (network error); the second phone still gets its reminder.
    const flaky = vi.fn(async () => {
      calls++;
      if (calls === 1) throw new TypeError('fetch failed');
      return ok();
    });
    const first = await runCron(env, new Date('2026-12-07T12:30:00Z'), flaky);
    expect(first).toMatchObject({ sent: 1, errors: 2 }); // the broken record + the failed push
    const failed = [a, b].find(({ id }) => (rec(env, id).log ?? []).length === 0)!;
    expect(rec(env, failed.id).sent).toEqual([]);
    // Next run (still within the catch-up window): the failed one is sent, the other not again.
    const second = await runCron(env, new Date('2026-12-07T12:35:00Z'), vi.fn(async () => ok()));
    expect(second).toMatchObject({ sent: 1, errors: 1 });
    expect(rec(env, a.id).log?.map((e) => e.outcome)).toEqual(['sent']);
    expect(rec(env, b.id).log?.map((e) => e.outcome)).toEqual(['sent']);
  });

  it('keeps settings the phone changed while a reminder was being sent', async () => {
    const env = makeEnv();
    const { id, secret } = await register(env);
    // While the push is in flight, the phone moves its gym time.
    const push = vi.fn(async () => {
      await call(env, 'PUT', `/reminders/${id}`, { schedule: { ...schedule, gymTime: '07:00' } }, secret);
      return ok();
    });
    expect((await runCron(env, new Date('2026-12-07T12:30:00Z'), push)).sent).toBe(1);
    expect(rec(env, id).schedule.gymTime).toBe('07:00'); // not overwritten by the cron's copy
    expect(rec(env, id).sent).toEqual(['2026-12-07:gym-30']); // and the cron's part is saved
  });

  it('does not bring back a phone that turned reminders off while a reminder was being sent', async () => {
    const env = makeEnv();
    const { id, secret } = await register(env);
    const push = vi.fn(async () => {
      await call(env, 'DELETE', `/reminders/${id}`, undefined, secret);
      return ok();
    });
    await runCron(env, new Date('2026-12-07T12:30:00Z'), push);
    expect(env.REMINDERS.data.size).toBe(0);
  });

  it('answers 400 for a malformed endpoint and 500 (not 400) for its own errors', async () => {
    const env = makeEnv();
    expect((await call(env, 'POST', '/reminders', { subscription: { ...subscription, endpoint: 'not a url' }, schedule })).status).toBe(400);
    const broken = { ...env, REMINDERS: { ...env.REMINDERS, list: async () => { throw new TypeError('kv down'); } } };
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await call(broken, 'POST', '/reminders', { subscription, schedule })).status).toBe(500);
    quiet.mockRestore();
  });

  it('forgets phones whose subscription is gone', async () => {
    const env = makeEnv();
    await register(env);
    const res = await runCron(env, new Date('2026-12-07T12:30:00Z'), vi.fn(async () => ({ ok: false, status: 410, gone: true })));
    expect(res.removed).toBe(1);
    expect(env.REMINDERS.data.size).toBe(0);
  });
});
