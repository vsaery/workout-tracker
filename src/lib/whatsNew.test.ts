import { describe, expect, it } from 'vitest';
import pkg from '../../package.json';
import { compareVersions, MAX_SHOWN, notesToShow, RELEASES, releasesUpTo, type Release } from './whatsNew';

const list: Release[] = ['1.7.0', '1.6.1', '1.6.0', '1.5.2', '1.5.1'].map((version) => ({ version, items: [`in ${version}`] }));
const versions = (r: Release[]) => r.map((x) => x.version);

describe("what's new", () => {
  it('has notes for the version being released, newest first, short and unique', () => {
    expect(versions(RELEASES), `add release notes for ${pkg.version} to src/lib/whatsNew.ts`).toContain(pkg.version);
    for (let i = 1; i < RELEASES.length; i++) expect(compareVersions(RELEASES[i - 1].version, RELEASES[i].version)).toBeGreaterThan(0);
    for (const r of RELEASES) {
      expect(r.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(r.items.length).toBeGreaterThan(0);
      expect(r.items.length).toBeLessThanOrEqual(5);
      for (const item of r.items) expect(item.length, item).toBeLessThanOrEqual(120);
    }
  });

  it('compares versions by number, not text', () => {
    expect(compareVersions('1.10.0', '1.9.2')).toBeGreaterThan(0);
    expect(compareVersions('1.6.0', '1.6.0')).toBe(0);
    expect(compareVersions('1.5.2', '1.6.0')).toBeLessThan(0);
  });

  it('shows everything since the version last seen, up to the current one', () => {
    expect(versions(notesToShow('1.5.2', '1.6.1', true, list))).toEqual(['1.6.1', '1.6.0']);
    expect(versions(notesToShow('1.6.0', '1.6.1', false, list))).toEqual(['1.6.1']);
  });

  it('shows nothing when nothing changed, or after a rollback', () => {
    expect(notesToShow('1.6.1', '1.6.1', true, list)).toEqual([]);
    expect(notesToShow('1.7.0', '1.6.1', true, list)).toEqual([]);
  });

  it('stays quiet on a fresh install but tells existing users about the current release', () => {
    expect(notesToShow(undefined, '1.6.0', false, list)).toEqual([]);
    expect(versions(notesToShow(undefined, '1.6.0', true, list))).toEqual(['1.6.0']);
  });

  it(`shows at most ${MAX_SHOWN} releases after a long gap, and lists releases up to the current one`, () => {
    expect(versions(notesToShow('1.0.0', '1.7.0', true, list))).toEqual(['1.7.0', '1.6.1', '1.6.0']);
    expect(versions(releasesUpTo('1.6.0', list))).toEqual(['1.6.0', '1.5.2', '1.5.1']);
  });
});
