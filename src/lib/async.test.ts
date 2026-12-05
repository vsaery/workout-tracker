import { describe, expect, it } from 'vitest';
import { TIMED_OUT, withTimeout } from './async';

describe('withTimeout', () => {
  it('returns the value when the promise settles in time', async () => {
    await expect(withTimeout(Promise.resolve(5), 50, TIMED_OUT)).resolves.toBe(5);
  });

  it('returns the fallback when the promise never settles', async () => {
    await expect(withTimeout(new Promise(() => {}), 20, TIMED_OUT)).resolves.toBe(TIMED_OUT);
  });

  it('passes errors through', async () => {
    await expect(withTimeout(Promise.reject(new Error('x')), 50, TIMED_OUT)).rejects.toThrow('x');
  });
});
