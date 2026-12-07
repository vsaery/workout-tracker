import type {
  CardioEntry,
  Experience,
  Goal,
  Machine,
  Profile,
  Session,
  SessionBody,
  SetEntry,
  StrengthEntry,
} from '../types';
import { entryStats, exerciseHistory, formatDuration, formatKg, isSetFilled, normalizeName, setSummary } from './calc';
import { parseDateKey, toDateKey } from './dates';
import { newId } from './ids';

export const GOAL_LABELS: Record<Goal, string> = {
  strength: 'Get stronger',
  muscle: 'Build muscle',
  fatloss: 'Lose fat',
  fitness: 'General fitness',
  endurance: 'Endurance',
};

export const EXPERIENCE_LABELS: Record<Experience, string> = {
  beginner: 'Beginner (< 1 year)',
  intermediate: 'Intermediate (1–3 years)',
  advanced: 'Advanced (3+ years)',
};

export type CoachRequest = 'review' | 'plan' | 'routine' | 'question';

export const REQUEST_LABELS: Record<CoachRequest, string> = {
  review: 'Review my progress',
  plan: 'Plan next week',
  routine: 'Next session',
  question: 'Ask a question',
};

const REQUEST_TEXT: Record<CoachRequest, (p: Profile) => string> = {
  review: () =>
    'Review my training over this period: what is going well, what is stalling or out of balance, and the 3 most useful changes I should make.',
  plan: (p) =>
    `Plan my next week of training${p.daysPerWeek ? ` (${p.daysPerWeek} days)` : ''}. Use my recent numbers to set the reps and weights, progressing where it makes sense. Give one routine per training day.`,
  routine: () => 'Build the routine for my next session, based on what I have done recently and what is due.',
  question: () => '',
};

// ---------- prompt ----------

const MACHINE_NAME: Record<Machine, string> = { treadmill: 'Treadmill', bike: 'Bike', other: 'Cardio' };

function cardioLine(c: CardioEntry): string {
  const name = c.machine === 'other' && c.label?.trim() ? c.label.trim() : MACHINE_NAME[c.machine];
  const parts = [
    c.durationSec ? formatDuration(c.durationSec) : '',
    c.speedKmh !== undefined ? `${formatKg(c.speedKmh)} km/h` : '',
    c.inclinePct !== undefined ? `${formatKg(c.inclinePct)}% incline` : '',
    c.level !== undefined ? `level ${formatKg(c.level)}` : '',
  ].filter(Boolean);
  return parts.length ? `${name} ${parts.join(', ')}` : name;
}

function strengthLine(e: StrengthEntry): string {
  const bar = e.weightMode === 'perSide' && e.baseWeightKg ? ` (+${formatKg(e.baseWeightKg)} kg bar)` : '';
  const rpe = e.rpe ? `, RPE ${e.rpe}` : '';
  return `${e.name.trim()}: ${setSummary(e)}${bar}${rpe}`;
}

function sessionBlock(s: Session): string {
  const lines: string[] = [];
  const day = parseDateKey(s.date).toLocaleDateString('en-GB', { weekday: 'short' });
  lines.push(`### ${s.date} (${day})`);
  const warm = [
    ...s.warmup.cardio.map(cardioLine),
    ...s.warmup.exercises
      .filter((e) => e.name.trim())
      .map((e) => `${e.name.trim()}${e.sets || e.reps ? ` ${e.sets ?? 1}×${e.reps ?? '?'}` : ''}`),
  ];
  if (warm.length) lines.push(`- Warm up: ${warm.join('; ')}`);
  const work = s.workout.exercises.filter((e) => e.name.trim() && e.sets.some(isSetFilled));
  work.forEach((e) => lines.push(`- ${strengthLine(e)}`));
  const core = s.cooldown.core.filter((e) => e.name.trim() && e.sets.some(isSetFilled));
  if (core.length) lines.push(`- Core: ${core.map(strengthLine).join('; ')}`);
  if (s.cooldown.cardio.length) lines.push(`- Cool down: ${s.cooldown.cardio.map(cardioLine).join('; ')}`);
  if (s.notes.trim()) lines.push(`- My notes: ${s.notes.trim().replace(/\s+/g, ' ')}`);
  return lines.join('\n');
}

function profileBlock(p: Profile): string {
  const rows: string[] = [];
  if (p.age) rows.push(`Age: ${p.age}`);
  if (p.sex && p.sex !== 'other') rows.push(`Sex: ${p.sex}`);
  if (p.heightCm) rows.push(`Height: ${formatKg(p.heightCm)} cm`);
  if (p.weightKg) rows.push(`Body weight: ${formatKg(p.weightKg)} kg`);
  if (p.goal) rows.push(`Main goal: ${GOAL_LABELS[p.goal]}`);
  if (p.experience) rows.push(`Experience: ${EXPERIENCE_LABELS[p.experience]}`);
  if (p.daysPerWeek) rows.push(`Can train: ${p.daysPerWeek} days a week`);
  if (p.sessionMinutes) rows.push(`Session length: about ${p.sessionMinutes} minutes`);
  if (p.equipment?.trim()) rows.push(`Equipment: ${p.equipment.trim()}`);
  if (p.injuries?.trim()) rows.push(`Injuries / limits: ${p.injuries.trim()}`);
  if (p.notes?.trim()) rows.push(`Other: ${p.notes.trim()}`);
  return rows.length ? rows.map((r) => `- ${r}`).join('\n') : '- (not filled in yet)';
}

/** One line per exercise over the period: sessions, first → latest, best. */
function trendBlock(sessions: Session[]): string {
  const names = new Map<string, string>();
  for (const s of sessions)
    for (const e of [...s.workout.exercises, ...s.cooldown.core])
      if (e.name.trim() && e.sets.some(isSetFilled)) names.set(normalizeName(e.name), e.name.trim());
  const lines: string[] = [];
  for (const [key, name] of names) {
    const h = exerciseHistory(sessions, key);
    const stats = h.map((p) => ({ date: p.date, ...entryStats(p.entry) }));
    const first = stats[0];
    const last = stats[stats.length - 1];
    let detail: string;
    if (stats.some((s) => s.topWeight)) {
      const best = Math.max(...stats.map((s) => s.topWeight ?? 0));
      detail = `heaviest set ${formatKg(first.topWeight)} → ${formatKg(last.topWeight)} kg total (best ${formatKg(best)} kg)`;
    } else if (stats.some((s) => s.maxDuration)) {
      detail = `longest ${formatDuration(first.maxDuration)} → ${formatDuration(last.maxDuration)}`;
    } else {
      detail = `most reps ${first.maxReps ?? 0} → ${last.maxReps ?? 0}`;
    }
    lines.push(`- ${name}: ${h.length}× · ${detail}`);
  }
  return lines.join('\n');
}

export const ROUTINE_FENCE = 'workout-routine';

const FORMAT_EXAMPLE = `{
  "name": "Push day A",
  "warmup": {
    "cardio": [{ "machine": "treadmill", "minutes": 8, "speedKmh": 6, "inclinePct": 6 }],
    "exercises": [{ "name": "Arm circles", "sets": 2, "reps": 15 }]
  },
  "workout": [
    { "name": "Bench press", "weightMode": "perSide", "barKg": 20,
      "sets": [{ "reps": 8, "kg": 25 }, { "reps": 8, "kg": 25 }, { "reps": 6, "kg": 27.5 }] },
    { "name": "Lateral raise", "weightMode": "perSide",
      "sets": [{ "reps": 12, "kg": 8 }, { "reps": 12, "kg": 8, "drops": [{ "reps": 8, "kg": 6 }, { "reps": 6, "kg": 4 }] }] }
  ],
  "core": [{ "name": "Plank", "measure": "time", "sets": [{ "seconds": 45 }, { "seconds": 45 }] }],
  "cooldown": [{ "machine": "bike", "minutes": 8, "level": 4 }],
  "notes": "Short tips for the day: target RPE, tempo, rest times."
}`;

export interface PromptOptions {
  request: CoachRequest;
  weeks: number;
  extra?: string;
  today: string;
}

/** The message shared to the Claude app: profile, recent training and how to reply with routines. */
export function buildCoachPrompt(profile: Profile, allSessions: Session[], opts: PromptOptions): string {
  const start = parseDateKey(opts.today);
  start.setDate(start.getDate() - opts.weeks * 7);
  const from = toDateKey(start);
  const sessions = allSessions
    .filter((s) => s.date >= from && s.date <= opts.today)
    .sort((a, b) => a.date.localeCompare(b.date));

  const ask = [REQUEST_TEXT[opts.request](profile), opts.extra?.trim()].filter(Boolean).join('\n\n');
  const perWeek = (sessions.length / opts.weeks).toFixed(1);

  return [
    `You are my personal strength and conditioning coach. I log my gym sessions in a workout app; below is my profile and my training from the last ${opts.weeks} weeks (today is ${opts.today}).`,
    '',
    '## What I want',
    ask || 'Give me feedback on my recent training.',
    '',
    '## My profile',
    profileBlock(profile),
    '',
    `## Training summary (${sessions.length} sessions, ${perWeek} per week)`,
    sessions.length ? trendBlock(sessions) : '- No sessions logged in this period.',
    '',
    '## Sessions',
    'Each session has a warm up, the main workout, then core and cool down. Weights are kg; "kg/side" means per side of a bar or machine, "+20 kg bar" is the bar weight. "8×15 → 4×10" is a drop set (one set, carried on at a lower weight). RPE is 1–10.',
    '',
    sessions.length ? sessions.map(sessionBlock).join('\n\n') : '(none)',
    '',
    '## How to reply',
    'Explain your reasoning briefly and practically. If you suggest any routines, end your reply with each routine in its own code block labelled ' +
      `${ROUTINE_FENCE}, exactly in this JSON format, so I can import it into my app. Use kg, "perSide" when I load each side (add "barKg" for the bar), "total" otherwise, "measure": "time" with "seconds" for holds, and "drops" on a set for a drop set. Keep explanations outside the code blocks.`,
    '',
    '```' + ROUTINE_FENCE,
    FORMAT_EXAMPLE,
    '```',
  ].join('\n');
}

// ---------- importing routines from Claude's reply ----------

export interface ImportedRoutine {
  name: string;
  body: SessionBody;
}

const num = (x: unknown): number | undefined => {
  const n = typeof x === 'string' ? Number(x.replace(',', '.')) : typeof x === 'number' ? x : NaN;
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};
const str = (x: unknown): string => (typeof x === 'string' ? x.trim() : '');
const arr = (x: unknown): Record<string, unknown>[] =>
  Array.isArray(x) ? x.filter((i): i is Record<string, unknown> => !!i && typeof i === 'object') : [];

function toCardio(c: Record<string, unknown>): CardioEntry {
  const m = str(c.machine).toLowerCase();
  const machine: Machine = m === 'treadmill' ? 'treadmill' : m === 'bike' || m.includes('cycle') ? 'bike' : 'other';
  const minutes = num(c.minutes);
  const seconds = num(c.seconds);
  return {
    id: newId(),
    machine,
    label: machine === 'other' && str(c.machine) ? str(c.machine) : undefined,
    durationSec: minutes !== undefined || seconds !== undefined ? Math.round((minutes ?? 0) * 60 + (seconds ?? 0)) : undefined,
    speedKmh: num(c.speedKmh),
    inclinePct: num(c.inclinePct),
    level: num(c.level),
  };
}

function toSet(s: Record<string, unknown>): SetEntry {
  const minutes = num(s.minutes);
  const seconds = num(s.seconds);
  const drops = arr(s.drops)
    .map((d) => ({ id: newId(), reps: num(d.reps), weightKg: num(d.kg ?? d.weightKg) }))
    .filter((d) => d.reps !== undefined || d.weightKg !== undefined)
    .slice(0, 6);
  return {
    id: newId(),
    reps: num(s.reps),
    weightKg: num(s.kg ?? s.weightKg),
    durationSec: minutes !== undefined || seconds !== undefined ? Math.round((minutes ?? 0) * 60 + (seconds ?? 0)) : undefined,
    ...(drops.length ? { drops } : {}),
  };
}

function toStrength(e: Record<string, unknown>): StrengthEntry | null {
  const name = str(e.name);
  if (!name) return null;
  let sets: SetEntry[] = arr(e.sets).map(toSet);
  // Also accept the shorthand { "sets": 3, "reps": 10, "kg": 20 }.
  const count = num(e.sets);
  if (sets.length === 0 && count) {
    sets = Array.from({ length: Math.min(Math.round(count), 20) }, () => toSet(e));
  }
  if (sets.length === 0) sets = [{ id: newId() }];
  const timed = str(e.measure) === 'time' || sets.some((s) => s.durationSec !== undefined && s.reps === undefined);
  return {
    id: newId(),
    name,
    weightMode: str(e.weightMode) === 'perSide' ? 'perSide' : 'total',
    baseWeightKg: num(e.barKg ?? e.baseWeightKg),
    measure: timed ? 'time' : 'reps',
    sets,
  };
}

function toRoutine(r: Record<string, unknown>, index: number): ImportedRoutine | null {
  const warm = (r.warmup && typeof r.warmup === 'object' ? r.warmup : {}) as Record<string, unknown>;
  const body: SessionBody = {
    warmup: {
      cardio: arr(warm.cardio).map(toCardio),
      exercises: arr(warm.exercises)
        .filter((e) => str(e.name))
        .map((e) => ({ id: newId(), name: str(e.name), sets: num(e.sets), reps: num(e.reps) })),
    },
    workout: { exercises: arr(r.workout).map(toStrength).filter((e): e is StrengthEntry => e !== null) },
    cooldown: {
      core: arr(r.core).map(toStrength).filter((e): e is StrengthEntry => e !== null),
      cardio: arr(r.cooldown).map(toCardio),
    },
    notes: str(r.notes),
  };
  const items =
    body.warmup.cardio.length + body.warmup.exercises.length + body.workout.exercises.length + body.cooldown.core.length + body.cooldown.cardio.length;
  if (items === 0) return null;
  return { name: str(r.name) || `Routine from Claude ${index + 1}`, body };
}

/**
 * Finds routines in a pasted Claude reply: ```workout-routine (or ```json) blocks,
 * or the whole text as JSON. Each block may hold one routine or an array of them.
 */
export function parseRoutines(text: string): ImportedRoutine[] {
  const candidates: string[] = [];
  const fence = /```[ \t]*([\w-]*)[^\n]*\n([\s\S]*?)```/g;
  for (const m of text.matchAll(fence)) {
    const lang = m[1].toLowerCase();
    if (lang === ROUTINE_FENCE || lang === 'json' || lang === '') candidates.push(m[2]);
  }
  if (candidates.length === 0) candidates.push(text);

  const out: ImportedRoutine[] = [];
  for (const c of candidates) {
    let data: unknown;
    try {
      data = JSON.parse(c.trim());
    } catch {
      continue;
    }
    const list = Array.isArray(data) ? arr(data) : data && typeof data === 'object' ? [data as Record<string, unknown>] : [];
    for (const r of list) {
      const routine = toRoutine(r, out.length);
      if (routine) out.push(routine);
    }
  }
  if (out.length === 0) {
    throw new Error(
      `No routine found. Copy Claude's whole reply (or just the \`\`\`${ROUTINE_FENCE} blocks) and try again. If Claude didn't include one, ask it: "Give me that as a ${ROUTINE_FENCE} block."`,
    );
  }
  return out;
}
