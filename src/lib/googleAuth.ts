import { GOOGLE_CLIENT_ID } from '../config';

/**
 * Google sign-in for Drive backup, using Google Identity Services' token model (no server).
 * Access tokens last about an hour; a new one needs a tap (Google opens a short sign-in window,
 * which usually closes by itself once you've agreed the first time).
 */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const TOKEN_KEY = 'driveToken';

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}
interface TokenClient {
  requestAccessToken(o?: { prompt?: string }): void;
}
interface Gis {
  accounts: {
    oauth2: {
      initTokenClient(c: {
        client_id: string;
        scope: string;
        callback: (r: TokenResponse) => void;
        error_callback?: (e: { type: string; message?: string }) => void;
      }): TokenClient;
      hasGrantedAllScopes(r: TokenResponse, ...scopes: string[]): boolean;
      revoke(token: string, done?: () => void): void;
    };
  };
}
declare global {
  interface Window {
    google?: Gis;
  }
}

export const isDriveConfigured = () => GOOGLE_CLIENT_ID !== '';

let scriptPromise: Promise<void> | null = null;

/** Loads Google's sign-in script ahead of time, so a tap can open the sign-in window immediately. */
export function preloadGoogle(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      scriptPromise = null;
      s.remove();
      reject(new Error("Couldn't reach Google. Check your internet connection."));
    };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

/** A still-valid token from an earlier sign-in, or null. */
export function cachedToken(): string | null {
  try {
    const t = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null') as { token: string; expiresAt: number } | null;
    if (t && t.expiresAt > Date.now() + 60_000) return t.token;
  } catch {
    // Corrupt entry: treat as signed out.
  }
  return null;
}

export function forgetToken(revoke = false): void {
  const t = cachedToken();
  localStorage.removeItem(TOKEN_KEY);
  if (revoke && t) window.google?.accounts.oauth2.revoke(t);
}

/**
 * Opens Google's sign-in window. Call it straight from a tap (before any await), or the
 * browser may block the window.
 */
export function requestToken(): Promise<string> {
  const start = (gis: Gis) =>
    new Promise<string>((resolve, reject) => {
      const client = gis.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: DRIVE_SCOPE,
        callback: (r) => {
          if (r.error || !r.access_token) {
            reject(new Error(r.error_description || r.error || 'Google sign-in failed.'));
          } else if (!gis.accounts.oauth2.hasGrantedAllScopes(r, DRIVE_SCOPE)) {
            reject(new Error('Tick the Google Drive permission to turn on backup.'));
          } else {
            const expiresAt = Date.now() + (r.expires_in ?? 3600) * 1000;
            localStorage.setItem(TOKEN_KEY, JSON.stringify({ token: r.access_token, expiresAt }));
            resolve(r.access_token);
          }
        },
        error_callback: (e) =>
          reject(
            new Error(
              e.type === 'popup_closed'
                ? 'Google sign-in was closed before finishing.'
                : e.type === 'popup_failed_to_open'
                  ? 'The Google sign-in window was blocked. Tap again.'
                  : e.message || 'Google sign-in failed.',
            ),
          ),
      });
      client.requestAccessToken({ prompt: '' });
    });

  // Synchronous when the script is already loaded, so the window opens within the tap.
  if (window.google?.accounts?.oauth2) return start(window.google);
  return preloadGoogle().then(() => start(window.google!));
}
