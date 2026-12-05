/**
 * Light / dark / follow the phone. A per-device display preference, so it lives in localStorage
 * (not in IndexedDB or backups). index.html applies it before first paint to avoid a flash.
 */
export type ThemePref = 'system' | 'light' | 'dark';

const KEY = 'theme';
/** Page background per theme, for the Android status bar (`theme-color`). Keep in sync with styles.css. */
const BG = { light: '#f3f3f1', dark: '#121314' } as const;

export function parseThemePref(v: string | null | undefined): ThemePref {
  return v === 'light' || v === 'dark' ? v : 'system';
}

export function getThemePref(): ThemePref {
  try {
    return parseThemePref(localStorage.getItem(KEY));
  } catch {
    return 'system';
  }
}

export function applyTheme(pref: ThemePref): void {
  const root = document.documentElement;
  if (pref === 'system') delete root.dataset.theme;
  else root.dataset.theme = pref;
  // The two theme-color tags pick a colour by media query; a forced theme sets both to its colour.
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    const scheme = m.media.includes('dark') ? 'dark' : 'light';
    m.content = BG[pref === 'system' ? scheme : pref];
  });
}

export function setThemePref(pref: ThemePref): void {
  try {
    if (pref === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, pref);
  } catch {
    /* storage unavailable: still apply for this visit */
  }
  applyTheme(pref);
}
