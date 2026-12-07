import { describe, expect, it } from 'vitest';
import { addDays, dueSlots, isTime, isTimeZone, localParts, type Schedule } from './schedule';

// India is UTC+5:30 with no daylight saving: 12:30Z = 18:00 local.
const base: Schedule = { days: [1, 3, 5], gymTime: '18:30', plan: true, planTime: '23:00', tz: 'Asia/Kolkata' };
const at = (iso: string) => new Date(iso);
const kinds = (now: string, s = base) => dueSlots(at(now), s).map((x) => x.id);

describe('schedule', () => {
  it('reads local date, weekday and minute in the user time zone', () => {
    expect(localParts(at('2026-12-07T12:30:00Z'), 'Asia/Kolkata')).toEqual({ date: '2026-12-07', weekday: 1, minute: 18 * 60 });
    expect(localParts(at('2026-12-07T20:00:00Z'), 'Asia/Kolkata').date).toBe('2026-12-08'); // 01:30 next day
  });

  it('sends three gym reminders on gym days: 30, 15 and 0 minutes before', () => {
    // Monday 7 Dec 2026, gym at 18:30 IST.
    expect(kinds('2026-12-07T12:30:00Z')).toEqual(['2026-12-07:gym-30']); // 18:00
    expect(kinds('2026-12-07T12:41:59Z')).toEqual(['2026-12-07:gym-30']); // a late cron run still catches it
    expect(kinds('2026-12-07T12:42:00Z')).toEqual([]);
    expect(kinds('2026-12-07T12:46:00Z')).toEqual(['2026-12-07:gym-15']);
    expect(kinds('2026-12-07T13:00:00Z')).toEqual(['2026-12-07:gym-0']);
    expect(kinds('2026-12-07T13:11:00Z')).toEqual(['2026-12-07:gym-0']);
    expect(kinds('2026-12-07T13:12:00Z')).toEqual([]);
  });

  it('stays quiet on rest days', () => {
    expect(kinds('2026-12-08T12:30:00Z')).toEqual([]); // Tuesday
  });

  it('sends "plan tomorrow" at 23:00 only on nights before a gym day', () => {
    expect(kinds('2026-12-08T17:30:00Z')).toEqual(['2026-12-09:plan']); // Tue 23:00 → Wed is a gym day
    expect(kinds('2026-12-07T17:30:00Z')).toEqual([]); // Mon 23:00 → Tue is a rest day
    expect(kinds('2026-12-08T17:30:00Z', { ...base, plan: false })).toEqual([]);
  });

  it('handles a gym time just after midnight (reminder the evening before)', () => {
    const s = { ...base, gymTime: '00:15', plan: false };
    // Sun 6 Dec 23:45 IST = 18:15Z: 30 minutes before Monday 00:15.
    expect(kinds('2026-12-06T18:15:00Z', s)).toEqual(['2026-12-07:gym-30']);
  });

  it('follows daylight saving in zones that have it', () => {
    const s: Schedule = { ...base, tz: 'Europe/London', days: [0, 1, 2, 3, 4, 5, 6], plan: false };
    expect(kinds('2026-07-06T17:00:00Z', s)).toEqual(['2026-07-06:gym-30']); // BST: 18:00 local
    expect(kinds('2026-12-07T18:00:00Z', s)).toEqual(['2026-12-07:gym-30']); // GMT: 18:00 local
  });

  it('validates inputs', () => {
    expect(isTime('18:30')).toBe(true);
    expect(isTime('24:00')).toBe(false);
    expect(isTimeZone('Asia/Kolkata')).toBe(true);
    expect(isTimeZone('Mars/Olympus')).toBe(false);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});
