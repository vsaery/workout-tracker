# Workout Tracker — Project Instructions

A personal workout-tracking web app, installed on an Android phone as a PWA (Progressive Web App). Single user, no login. Used one-handed at the gym, often offline.

## Product principles
- **Minimal, clean, intuitive.** Few screens, big tap targets (min 44px), no clutter. Logging a set should take 1–2 taps.
- **Mobile-first.** Design for ~360–412px wide Android screens; desktop is secondary.
- **Offline-first.** Every feature works with no network. Never lose entered data: autosave on every change.
- **Fast entry.** Numeric keypad for numbers (`inputmode="decimal"`); "Add set" copies the previous set; last session's values show as placeholders, with a "Use last" button to copy them. (No +/− steppers: they didn't fit set rows at 360px.)
- **Theme**: follows the phone (`prefers-color-scheme`) by default; Settings → App → Theme can force Light or Dark. Stored per device in localStorage `theme` (not in backups), applied as `data-theme` on `<html>` by an inline script in `index.html` before first paint (`src/lib/theme.ts` mirrors it).
- **Look (v1.2, designed with V0)**: safety-orange accent, gold for PRs, Geist / Geist Mono fonts (`@fontsource-variable`, bundled so they work offline), Lucide icons (`lucide-react`). Tokens are CSS variables at the top of `src/styles.css`.
- **Logging flow**: set rows are `# · Reps · kg · ✓`. Tapping ✓ marks the set done and fills empty cells from the placeholders (last time / previous set). Ticking the last set opens the RPE bottom sheet, which then opens the next exercise. Only the current exercise is expanded; the rest are compact rows. A sticky stepper (Warm up / Workout / Core) shows progress and jumps between sections. Warm-up and cardio items have their own ✓. **Drop sets**: "Drop set" (next to "Add set", reps exercises only) adds an indented ↳ step to the current set (first not ticked, else the last), pre-filled from last time's matching step or the same reps ~25% lighter on plate steps (`dropWeight`); × removes a step. A drop set is one set: it's done with its set, "Add set" copies only the main part.

## Daily workout structure
Each day's session has three sections, in this order:

### 1. Warm Up
- **Cardio** (zero or more): machine (Treadmill / Bike / Other), duration (min:sec), speed (km/h), incline (%). Bike shows resistance/level instead of incline.
- **Warm-up exercises**: name, reps (optional sets).

### 2. Workout / Exercise
Per exercise:
- Name (autocomplete from exercise library)
- **Sets logged individually**: each set row has reps + weight (kg). New rows pre-fill from the previous set.
- **Weight mode**: `per side` or `total` toggle per exercise. Per-side entries store the per-side value and also display the calculated total (per side × 2 + optional bar/machine base weight). Progress/PRs use the total.
- Bodyweight exercises allowed (weight optional).
- **Difficulty: RPE 1–10** per exercise.

### 3. Core / Abs / Cool Down
- **Core/abs/oblique exercises**: name, sets; each set is either reps (+ optional weight) **or** time (for holds like planks), chosen per exercise.
- **Cool-down cardio**: same fields as warm-up cardio.

An optional free-text note per session.

## Features (v1)
1. **Today / log screen**: the three sections above, collapsible; add/remove/reorder items. ‹ › move a day at a time, into the past and the future (planning ahead; future days open under the Today tab, past ones under History); a **Today** button shows on any other day. The small line above the title says Today / Tomorrow / Yesterday or the weekday date (one line).
   - **Planned days** (date after today): set up now, ticked on the day. They show outlined on the History calendar with a "Planned" chip, and are left out of logged counts, progress, PRs and the routines' "last done" (`loggedBy` in `insights.ts`, `useLoggedSessions` in `hooks.ts`). The start panel's rotation uses the days before the one shown.
2. **Reuse past workouts**:
   - Start today from a previous session or a saved routine/template (e.g. "Push day").
   - Show "last time" values next to each exercise.
   - Exercise library with autocomplete, built from names already used (plus a small starter list). Each exercise remembers its section, weight mode and reps-vs-time type.
3. **History calendar**: calendar/list of sessions; tap a day to view or edit it, or a future day to plan it.
4. **Progress & PRs**: per-exercise charts (top set weight, estimated 1RM, total volume over time) and personal-record badges when a set beats the previous best.
5. **Backup / restore**: export all data (sessions, routines, profile) to a JSON file and import it back (Settings, opened from the gear on the Coach screen). Settings is a menu (`#/settings`) with sub-pages `#/settings/notifications`, `/backup` (Drive + backup file), `/app` (theme, units, updates, install) and `/data` (keep my data, snapshots, delete all); each menu row says what is set. Backup prompts elsewhere link straight to `/settings/backup`. Remind the user to back up periodically.
6. **Coach (via the Claude phone app, no API)**: the app never calls Claude itself.
   - Profile (age, height, weight, goal, experience, days/week, session length, equipment, injuries, notes) stored in `meta` under `profile`.
   - "Ask Claude" builds a text prompt (`buildCoachPrompt` in `src/lib/coach.ts`): request type, profile, per-exercise trend, every session in the last 4/8/12 weeks, and the routine reply format. Shared via the Android share sheet (`navigator.share`) to the Claude app, or copied. A preview shows exactly what is shared.
   - Claude replies with routines in ```` ```workout-routine ```` JSON blocks; "Import routines from Claude" (`parseRoutines`) turns pasted replies into Routines. The parser is lenient (numbers as strings, `"sets": 3, "reps": 10, "kg": 20` shorthand, plain JSON, arrays). **Keep the format example in the prompt and the parser in sync.**
   - Routine notes carry Claude's tips and are copied to the day you start the routine.
   - A built-in coach calling the Claude API was considered and deferred: it is billed separately from the Claude app subscription and needs an API key.
7. **Google Drive backup** (so clearing Chrome or changing phones loses nothing). No backend:
   - Google Identity Services **token model** (`src/lib/googleAuth.ts`), scope `drive.file` only (the app sees just the files it creates). OAuth client ID in `src/config.ts`; empty = feature hidden. Client is in Google Cloud project "Workout Tracker"; authorized JavaScript origins `https://vsaery.github.io` and `http://localhost:5173`. Consent screen needs the privacy policy at `public/privacy.html` (keep it accurate if data handling changes).
   - Drive REST via `fetch` (`src/lib/drive.ts`). Folder "Workout Tracker backups": `workout-backup-latest.json` + one dated copy per day, newest 30 kept (`src/lib/driveBackup.ts`). Files use the normal backup format, so they also restore via "Restore from backup file".
   - Tokens last ~1 hour (cached in localStorage `driveToken`); no refresh tokens without a server. `DriveAutoBackup` backs up silently only while a token is valid (30 s after a change, every 3 min, on hide); otherwise the Today screen shows "Back up now" (the GIS popup needs a user tap).
   - Backups run one at a time (`serial` in `src/driveSync.ts`); same-name copies left by older racing backups are deleted, newest kept. The "changed since last backup" fingerprint is worked out only while Drive is connected, from `useData`, 1 s after the last change.
   - Safety: an empty app never uploads; uploads are skipped when the data fingerprint is unchanged; connecting offers a restore when Drive holds more workouts than the phone; restoring takes a snapshot first. The empty Today screen shows "Restore from Google Drive".
   - State in `meta` under `drive` ({ connected, email, lastBackupAt, fingerprint }); UI in `src/components/DriveUI.tsx`, actions in `src/driveSync.ts`.
8. **Gym reminders (push notifications)**: Settings → Notifications: gym days + gym time; pushes 30 and 15 min before and at the time, skipped once that day has a done set (only with "Use my streak and plan" on, since that is how the service learns the last workout date); optional "Plan tomorrow" at 23:00 on nights before gym days (opens `#/day/<tomorrow>`). Texts are tough-love, written fresh by Workers AI, with a built-in backup list (`worker/src/messages.ts`). The user asked for cheeky jabs about gains and the mirror too; never cruel, never about body weight, fat or health conditions.
   - A PWA can't schedule notifications itself, so a **Cloudflare Worker** (`worker/`, its own package and tsconfig, Vitest tests run by the root `npm test`) sends Web Push: cron every 5 min (each phone handled on its own: one failing record or push network error never stops the others; a push that threw is retried next run; a send writes only `sent`/`recent`/`log` onto a fresh read of the record, so settings changed or reminders turned off meanwhile win), KV `REMINDERS` (record `r:<id>`), Workers AI binding `AI` (model in `AI_MODEL`). Web Push (RFC 8291 encryption + RFC 8292 VAPID) is hand-written on WebCrypto in `worker/src/webpush.ts`, no library. Schedule maths (phone time zone via Intl, DST, gym just after midnight) in `worker/src/schedule.ts`.
   - API: `POST /reminders` → { id, secret } (only the secret's SHA-256 is stored), `PUT|DELETE /reminders/:id` and `POST /reminders/:id/test` and `GET /reminders/:id/log` with `Authorization: Bearer <secret>`, `GET /health`. CORS only for `ALLOWED_ORIGINS`; push endpoints must be a known push service; max 10 records. A push answered 404/410 deletes the record.
   - Timing: a reminder may go out up to `CATCH_UP_MIN` (12) minutes after its time, because Cloudflare cron runs can be late or skipped; older unhandled ones (within `LOOKBACK_MIN`, due after the phone signed up) are logged as `missed`. Each reminder has its own notification tag (`reminder-<slot id>`), so they stack instead of replacing each other. TTLs: 30 min / 20 min / 30 min / 1 h.
   - Log: `rec.log`, last 30 outcomes (sent = push service accepted, failed + status, trained = skipped, missed), shown newest first in Settings → Notifications → Recent reminders (`ReminderLog`).
   - App side: `src/lib/reminders.ts` (pure: settings, `reminderContext`, summaries), `src/reminders.ts` (permission, subscription, API; re-subscribes on its own when the service lost the phone), `src/components/RemindersUI.tsx` (Settings rows + `ReminderSync`, which sends the optional context — last workout date, week streak, next routine, never sets/weights — only when it changes or every 12 h). Notifications are shown by `public/push-sw.js`, pulled into the generated service worker via workbox `importScripts`. State in `meta` under `reminders`.
   - Config: `REMINDERS_API_URL` and `VAPID_PUBLIC_KEY` in `src/config.ts` (empty = hidden); `VAPID_PUBLIC_KEY` also in `worker/wrangler.jsonc`. The VAPID **private key is only a Wrangler secret** (`npx wrangler secret put VAPID_PRIVATE_KEY`), never committed. Keys: `npm run vapid-keys` in `worker/`. Changing the key pair invalidates every phone's subscription (they re-register on next use).
   - Live at https://workout-tracker-reminders.workout-tracker-reminders.workers.dev (the user's Cloudflare account; KV id in `wrangler.jsonc`; model `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, about 20 of the 10,000 free daily Neurons per text; `@cf/meta/llama-3.1-8b-instruct` was retired). Never rename the worker: the URL is baked into the app.
   - Deploy the worker: `cd worker; npx wrangler deploy` (separate from the GitHub Pages deploy; needs `npx wrangler login`). Local: `worker/.dev.vars` (git-ignored) holds dev keys; Workers AI needs Cloudflare login even in `wrangler dev`, so test locally with a config without the `ai` binding (falls back to the list).
   - `public/privacy.html` describes exactly what the service receives: keep it accurate.

Not in v1: rest timer, two-way cloud sync, accounts, unit switching, in-app AI calls (Workers AI writes reminder texts on the server; the app itself still never calls an AI).

## Units
- Weight: **kg**. Speed: **km/h**. Incline: %. Duration: mm:ss. Store numbers unitless in these units.

## Technical decisions
- **Stack**: React + TypeScript + Vite. Keep dependencies few.
- **PWA**: `vite-plugin-pwa` (manifest, service worker, offline caching, installable "Add to Home screen"). Icons + theme color included.
- **Storage**: IndexedDB via Dexie. All data stays on the device. Version the schema; write migrations instead of breaking old data. Days load through `loadSession` (`src/lib/loadSession.ts`): if a read hangs for 2.5 s it reopens the connection and retries; failures are shown on screen with details (never swallowed). **One window at a time** (`src/lib/instance.ts`, wired in `src/instance.ts`): the app may be open as the installed app and a Chrome tab; a hidden tab frozen by Android mid-read locks the data and every read elsewhere hangs (seen in v1.3.1). The window in front claims storage over a BroadcastChannel; others flush saves, close the DB (`disableAutoOpen`) and show "Open in another window". Start-up work that touches storage goes through `whenActive`.
- **Charts**: hand-made SVG line chart and sparkline (`src/components/LineChart.tsx`), no chart library.
- **Bottom sheets**: `src/components/Sheet.tsx` (portal + scrim, Escape closes). Used for RPE, exercise settings, save as routine, profile.
- **Styling**: plain CSS / CSS modules with CSS variables for light/dark themes. No heavy UI framework.
- **Routing**: simple client routing (hash-based so it works on any static host).
- **Hosting**: GitHub Pages (see "Deploying and upgrading" below). Static bundle with relative paths; HTTPS is required for PWA install.

## Data model
Types in `src/types.ts`, Dexie schema in `src/db.ts`.
- `sessions` (primary key `date`, YYYY-MM-DD, one per day): warmup { cardio[], exercises[] }, workout { exercises[] }, cooldown { core[], cardio[] }, notes, createdAt, updatedAt. An empty day is deleted, not stored.
- `templates` (routines): ++id, name, body (same shape as a session).
- `meta`: key/value (e.g. `lastBackupAt`).
- Exercises are stored **by name** inside entries. The exercise library is **derived** (`buildLibrary` in `src/lib/calc.ts`) from seed list + routines + sessions; the latest use decides weightMode/measure/bar weight. No separate library table. Any name typed into a day or routine is remembered this way. Suggestions (`suggest`) are a scrollable list: same section, then your own names (logged or in a routine) before starter names, most used/recent first; names already on the day are left out.
- Strength entry: { name, weightMode, baseWeightKg?, measure (reps|time), sets[{ reps?, weightKg?, durationSec?, done?, drops?[{ id, reps?, weightKg? }] }], rpe? }. `drops` (v1.5, optional, no migration): count toward volume and total reps; PRs, top weight, 1RM and set counts use the main part only; ignored for time measure. `setSummary` shows them as `8×15 → 4×10 → 2×7.5` (history, last time, Claude prompt). Claude routines may carry `"drops": [{ "reps", "kg" }]` on a set (in the prompt's format example and `parseRoutines`).
- v1.2 optional fields (no migration): `done?` on sets, cardio and warm-up items (undefined = old data, counts as done when filled in: `setIsDone`, `cardioDone`, `warmupDone`); `routine?` on a session body (name of the routine the day was started from; older days are matched by exercise overlap in `routineOf`); `source?: "claude"` on routines imported from Claude. `cloneBody` resets `done` to false.
- Derived stats (rotation "up next", PR timeline, weekly stats/streak, avg RPE, progress per section) live in `src/lib/insights.ts`.
- PRs compare against days *before* the session's date, using total weight (per side × 2 + bar). No PR badge the first time an exercise is logged.

## Project layout
- `src/lib/` pure logic (calc, insights, dates, backup, seed, coach, snapshots, drive) + Vitest tests. Shared helpers: `strengthEntries(body)` (workout + core entries) in `calc.ts`, `addDays(key, n)` in `dates.ts`
- `src/components/` inputs, cards (Strength/Cardio/Warmup), SessionEditor (shared by days and routines), Stepper (which item is open + the pinned section stepper), Sheet, LineChart
- `src/screens/` Session (Today / any day), History, Progress, Routines, Coach, ImportScreen (`#/coach/import`), `settings/` (menu + one file per sub-page, shared rows in `common.tsx`)
- `src/data.tsx` `DataProvider`: sessions and routines loaded once, live, for the whole app (`useSessions`/`useTemplates`/`useData` read it; never add per-screen whole-table queries). Templates come in id order (as in backups) and by name.
- `src/hooks.ts` hash routing, data hooks, debounced autosave (flushes on hide/unmount)
- `public/` icons; regenerate PNGs with `powershell -File scripts/make-icons.ps1`

## Deploying and upgrading without losing data
Hosted on **GitHub Pages**: live at https://vsaery.github.io/workout-tracker/ (repo `vsaery/workout-tracker`, public: code only, never data). Commits use the GitHub no-reply email set in the repo's local git config. `.github/workflows/deploy.yml` runs tests and the build on every push to `main` and publishes only if both pass. The user installed the app on their Android phone from the live URL (Chrome → Install app).

**Workout data lives only in the phone's IndexedDB, tied to the site's address.** Rules for every change:
1. **Never change the address.** Don't rename the GitHub repo or the GitHub account, and don't move hosts: the installed app and its data are bound to that origin and path. If a move is ever unavoidable, the user must export a backup file first and restore it on the new address.
2. **Release process:** bump `version` in `package.json` (semver) and the two lines in `package-lock.json`, **add the release notes** (newest first, a few short user-facing pointers) to `RELEASES` in `src/lib/whatsNew.ts` (a test fails without them), commit, push to `main`. The phone downloads the new version in the background and shows an "Update ready" banner (`src/components/UpdateBanner.tsx`, `registerType: 'prompt'`). Tapping Update writes pending saves (`flushAllSaves`), takes a `before-update` snapshot (in the *old* version, so it uses the old schema), then reloads. The new version then shows **What's new** (`WhatsNewOnUpdate` in `src/components/WhatsNew.tsx`): the notes of every release since the version last seen on this device (localStorage `whatsNewSeen`, at most 3), once; nothing on a fresh install; a phone with data but no record (updated from before v1.6.0) sees the current release. Settings → App → What's new lists all releases up to the current one.
3. **Schema changes:** adding optional fields needs no migration (Dexie only cares about indexes). Changing indexes or the shape of existing data needs a new `this.version(n).stores(...).upgrade(tx => ...)` in `src/db.ts`. Keep every old version block. Never drop or rename fields without migrating them. Add a test that writes data at the old version and opens it with the new one (fake-indexeddb).
4. **Old backups must still restore:** backup files and snapshots from any earlier version must import into the new one. When stored shapes change, bump `BACKUP_VERSION` and convert old shapes in `parseBackup`.
5. **Snapshots** (`src/lib/snapshots.ts`, a separate DB `workout-tracker-snapshots`): daily plus before each update, newest 10, restorable from Settings. Never make a breaking change to that DB's schema.
6. Rollback: `git revert` the bad commit and push. Data written by the newer version must still load in the older one, which is another reason for additive changes.

## Commands
- `npm run dev`: dev server (also on the LAN via `--host`; installing as an app and offline mode need HTTPS, so test those on a deployed build)
- `npm test`: unit tests · `npm run typecheck` · `npm run build`: output in `dist/`
- Node was installed with winget mid-session; a shell started earlier may not have it on PATH. `.claude/launch.json` uses the full `node.exe` path for the preview server.
- In dev builds, `window.db` exposes the Dexie database in the console.

## Conventions
- Keep components small; business logic (PR detection, 1RM, totals) in pure functions with unit tests (Vitest).
- Test UI at mobile viewport size (375×812) before calling a feature done.
- Dates are local-time calendar days.
