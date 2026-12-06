import { describe, expect, it, vi } from 'vitest';
import {
  aiPrompt,
  candidateLines,
  cleanAiLine,
  composeNotice,
  GO_LINES,
  GYM_LINES,
  PERSONAL_LINES,
  PLAN_LINES,
  pickPoolLine,
  titleFor,
  type AiBinding,
  type MessageInput,
} from './messages';

const gym30: MessageInput = { kind: 'gym-30', minutesBefore: 30, weekday: 'Monday' };
const full: MessageInput = { ...gym30, routine: 'Leg day', streakWeeks: 4, daysSince: 3 };

describe('handwritten pool', () => {
  it('has 150+ lines, all short enough for a notification, no duplicates', () => {
    const all = [...GYM_LINES, ...GO_LINES, ...PLAN_LINES, ...PERSONAL_LINES.map((l) => l.text)];
    expect(all.length).toBeGreaterThanOrEqual(150);
    expect(new Set(all).size).toBe(all.length);
    for (const l of all) expect(l.length, l).toBeLessThanOrEqual(110);
  });

  it('fills personal lines only with facts it has, and never leaves a placeholder', () => {
    const lines = candidateLines(full);
    expect(lines.some((l) => l.includes('Leg day'))).toBe(true);
    expect(lines.some((l) => l.includes('4 weeks') || l.includes('4-week'))).toBe(true);
    expect(lines.some((l) => l.includes('3 days'))).toBe(true);
    for (const l of lines) expect(l).not.toMatch(/[{}]/);
    // Without facts: generic lines only.
    expect(candidateLines(gym30).every((l) => GYM_LINES.includes(l))).toBe(true);
    // A 1-day gap or 1-week streak isn't worth shouting about.
    expect(candidateLines({ ...gym30, streakWeeks: 1, daysSince: 1 }).every((l) => GYM_LINES.includes(l))).toBe(true);
  });

  it('plan night uses plan lines; gym time adds go lines', () => {
    const plan = candidateLines({ kind: 'plan', minutesBefore: 0, weekday: 'Tuesday', routine: 'Push day' });
    expect(plan.every((l) => PLAN_LINES.includes(l) || l.includes('Push day'))).toBe(true);
    expect(plan.some((l) => l.startsWith('Tomorrow is Push day'))).toBe(true);
    expect(candidateLines({ ...gym30, kind: 'gym-0', minutesBefore: 0 }).some((l) => GO_LINES.includes(l))).toBe(true);
  });

  it('avoids recently sent lines', () => {
    const recent = GYM_LINES.slice(1);
    expect(pickPoolLine(gym30, recent, () => 0.99)).toBe(GYM_LINES[0]);
  });
});

describe('titles', () => {
  it('names the routine when known', () => {
    expect(titleFor(gym30)).toBe('Gym in 30 min');
    expect(titleFor({ ...full, kind: 'gym-15', minutesBefore: 15 })).toBe('Leg day in 15 min');
    expect(titleFor({ ...full, kind: 'gym-0' })).toBe('Leg day time. Go.');
    expect(titleFor({ ...full, kind: 'plan' })).toBe('Plan tomorrow');
  });
});

describe('AI lines', () => {
  it('tells the model the facts and the tone rules', () => {
    const [sys, user] = aiPrompt(full, ['Old line one']);
    expect(sys.content).toMatch(/tough-love/);
    expect(sys.content).toMatch(/never mention body weight/);
    expect(user.content).toMatch(/starts in 30 minutes/);
    expect(user.content).toMatch(/Leg day/);
    expect(user.content).toMatch(/4 weeks in a row/);
    expect(user.content).toMatch(/3 days ago/);
    expect(user.content).toMatch(/Old line one/);
  });

  it('cleans model output and rejects unusable lines', () => {
    expect(cleanAiLine('"Squats don’t care about your mood. Go." 💪', [])).toBe('Squats don’t care about your mood. Go.');
    expect(cleanAiLine("Here's your line: Get up and lift, champ. #gym", [])).toBe('Get up and lift, champ.');
    expect(cleanAiLine('Go.', [])).toBeUndefined(); // too short
    expect(cleanAiLine('x'.repeat(200), [])).toBeUndefined();
    expect(cleanAiLine('Stop being so fat and lazy, go train.', [])).toBeUndefined();
    expect(cleanAiLine('Get to the gym now!', ['get to the gym now'])).toBeUndefined(); // repeat
    expect(cleanAiLine(undefined, [])).toBeUndefined();
  });

  it('uses the AI line when good, the pool when the AI fails or misbehaves', async () => {
    const good: AiBinding = { run: vi.fn(async () => ({ response: 'Leg day won’t lift itself. Move.' })) };
    expect(await composeNotice(full, [], good, 'm')).toEqual({ title: 'Leg day in 30 min', body: 'Leg day won’t lift itself. Move.', source: 'ai' });

    const broken: AiBinding = { run: vi.fn(async () => { throw new Error('quota'); }) };
    const r1 = await composeNotice(full, [], broken, 'm');
    expect(r1.source).toBe('pool');
    expect(candidateLines(full)).toContain(r1.body);

    const rude: AiBinding = { run: vi.fn(async () => ({ response: 'You are pathetic, get up.' })) };
    expect((await composeNotice(full, [], rude, 'm')).source).toBe('pool');
    expect((await composeNotice(full, [], undefined, 'm')).source).toBe('pool');
  });
});
