/**
 * Release notes for the "What's new" sheet shown after an update (and in Settings → App).
 * Add an entry for every version you release, newest first: a few short, plain pointers about what
 * the user will notice. A test fails the build if package.json's version has no entry.
 */
export interface Release {
  version: string;
  items: string[];
}

export const RELEASES: Release[] = [
  {
    version: '1.6.0',
    items: [
      'Plan ahead: the › arrow now goes past today, so you can set up tomorrow and beyond.',
      'A Today button takes you back to today from any past or planned day.',
      'Planned days show outlined on the History calendar and only count toward progress and PRs once their day comes.',
      'This note now appears after each update. Find it again in Settings → App.',
    ],
  },
  {
    version: '1.5.2',
    items: ['Saving stays quick as your history grows.', 'Gym reminders keep going when the service has a hiccup.', 'Save as routine now tells you if it couldn’t save.'],
  },
  {
    version: '1.5.1',
    items: [
      'Each gym reminder is its own notification, so none get hidden.',
      'Reminders still go out if the service runs a few minutes late.',
      'Settings → Notifications → Recent reminders shows what was sent.',
    ],
  },
  {
    version: '1.5.0',
    items: ['Drop sets: add lighter steps to a set (8×15 → 4×10 → 2×7.5). They count toward volume; PRs use the main set.'],
  },
  {
    version: '1.4.1',
    items: ['Settings is a short menu: Notifications, Backup & restore, App, Data & safety.', 'Google Drive keeps one latest backup plus one copy per day.'],
  },
  {
    version: '1.4.0',
    items: ['Gym reminders: notifications 30 and 15 minutes before and at gym time, with a fresh tough-love line each time.'],
  },
];

/** Most releases shown at once after a long gap without updating. */
export const MAX_SHOWN = 3;

/** Compares "1.10.0" and "1.9.2" numerically: negative, 0 or positive. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** Releases up to and including `current`, newest first (Settings lists these). */
export const releasesUpTo = (current: string, releases = RELEASES) => releases.filter((r) => compareVersions(r.version, current) <= 0);

/**
 * What to show when the app starts as `current`, given the version last seen on this device:
 * - same version (or an older one after a rollback): nothing;
 * - never seen: nothing on a fresh install; on a phone that already has workouts (it updated from a
 *   version before this sheet existed), the current release's notes;
 * - otherwise every release after the one last seen, newest first, at most MAX_SHOWN.
 */
export function notesToShow(lastSeen: string | undefined, current: string, hasData: boolean, releases = RELEASES): Release[] {
  const upTo = releasesUpTo(current, releases);
  if (!lastSeen) return hasData ? upTo.filter((r) => r.version === current) : [];
  if (compareVersions(lastSeen, current) >= 0) return [];
  return upTo.filter((r) => compareVersions(r.version, lastSeen) > 0).slice(0, MAX_SHOWN);
}
