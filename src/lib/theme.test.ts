import { describe, expect, it } from 'vitest';
import { parseThemePref } from './theme';

describe('parseThemePref', () => {
  it('keeps light and dark, anything else follows the phone', () => {
    expect(parseThemePref('light')).toBe('light');
    expect(parseThemePref('dark')).toBe('dark');
    expect(parseThemePref(null)).toBe('system');
    expect(parseThemePref('blue')).toBe('system');
  });
});
