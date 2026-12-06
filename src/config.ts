/**
 * OAuth client ID for Google Drive backup, from Google Cloud Console (Clients → Web application).
 * A client ID is a public identifier, not a secret: it is safe in this public repo.
 * Its "Authorized JavaScript origins" must list https://vsaery.github.io and http://localhost:5173.
 * Empty string = Drive backup is hidden.
 */
export const GOOGLE_CLIENT_ID: string = '736288840355-ovogmbuujgdbtfp3n6gg2vbequkovke2.apps.googleusercontent.com';

/**
 * Reminder service (Cloudflare Worker in worker/) and its VAPID public key (not a secret).
 * Empty strings = reminders are hidden.
 */
export const REMINDERS_API_URL: string = 'https://workout-tracker-reminders.workout-tracker-reminders.workers.dev';
export const VAPID_PUBLIC_KEY: string = 'BMVY_jOOthuIQSa8PmTbbVVa6YsboNE_vKhOcrydqZV68g5Kbsd0y6OINkBCf9yr7-y9rN2e66rEzpGHv-PHccc';
