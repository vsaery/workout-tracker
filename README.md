<img src="public/icon-192.png" width="72" alt="" align="right">

# Workout Tracker

A minimal workout log for the gym, built to be used one-handed on an Android phone. It installs as an app from the browser (a PWA), works offline, and keeps all data on the phone, with optional backup to your own Google Drive and optional gym reminders.

**Open it:** https://vsaery.github.io/workout-tracker/

## Features

- **Daily log in three sections**
  - **Warm up:** cardio (treadmill, bike or other, with time, speed, incline or level) and warm-up exercises.
  - **Workout:** exercises with each set logged on its own (reps × kg), weight per side or total (the total is calculated, including bar weight), and difficulty as RPE 1–10.
  - **Core / Abs / Cool down:** core exercises by reps or time (for planks and other holds), then cool-down cardio.
- **Fast entry:** numeric keypad, "Add set" copies the previous set, last session's values show as placeholders, and "Use last" copies them.
- **Drop sets:** "Drop set" adds lighter steps to the set you're on (8×15 → 4×10 → 2×7.5). It stays one set, the drops count toward volume, and PRs use the main part.
- **Reuse:** start a day from a saved routine or a past workout, and pick exercise names from an autocomplete list.
- **Plan ahead:** the › arrow goes past today, so you can set up tomorrow (or any day) in advance. A **Today** button brings you back. Planned days show outlined in History and count toward progress only once their day comes.
- **History:** a calendar of your sessions; tap a day to view or edit it, or a future day to plan it.
- **Progress & PRs:** per-exercise charts of top set, estimated 1RM and volume, with personal-record badges.
- **Gym reminders (optional):** pick your gym days and time in Settings → Notifications, and the phone gets push notifications 30 and 15 minutes before and at gym time, with a fresh tough-love line each time (cheeky jabs about gains included), written by AI, with a built-in list as backup. Each reminder is its own notification. With "Use my streak and plan" on, they stop once you've logged a workout that day. A "plan tomorrow" reminder comes at 11 PM on nights before gym days. **Recent reminders** on the same page lists the last 30 and what happened to each (sent, refused, skipped or missed).
- **Coach via the Claude app:** fill in a profile, then "Ask Claude" shares your profile and recent training with the Claude phone app. Paste Claude's reply back to import the routines it suggests. The app itself never calls an AI service.
- **Backups:**
  - automatic Google Drive backup (optional)
  - backup files you can download or share, and restore later
  - safety snapshots on the phone, taken daily and before every update
- **Settings** (gear on the Coach screen): a short menu with Notifications, Backup & restore, App (theme, units, updates, install) and Data & safety (keep my data, snapshots, delete all). Each row shows what's set.
- **Light and dark themes**, following the phone's setting by default; Settings → App can force Light or Dark. Units are kg and km/h.
- **One window at a time:** if the app is open both as the installed app and in a Chrome tab, only the one in front uses the data; the other shows "Open in another window". This stops a frozen background tab from locking your data.

## Install on your phone

1. Open the link above in **Chrome** on Android.
2. Tap ⋮ → **Install app** (or **Add to Home screen**).
3. Open it from the home screen. It runs full-screen and works without a connection.

When a new version is out, the app shows **"A new version of the app is ready"**. Tap **Update**. Your data is kept: the app saves a snapshot first. After the update, a short **What's new** note lists the changes (also in Settings → App).

## Your data

- Everything is stored in the browser's storage (IndexedDB) **on your phone**. There is no account, and nothing is tracked.
- **Gym reminders** are the one exception: if you turn them on, a small service on Cloudflare stores your gym days and time, time zone and the phone's push address. With "Use my streak and plan" on, it also gets your last workout date, week streak and next routine name. It never gets sets or weights. It keeps a log of your last 30 reminders (time, text, outcome) so Settings can show them. Turning reminders off deletes the record.
- Clearing Chrome's data for the site, or uninstalling the app, deletes that storage. To stay safe:
  - **Google Drive backup** (Coach → ⚙ Settings → *Backup & restore*): the app keeps one "Latest" file, updated after each change, plus one dated copy per day for 30 days in a "Workout Tracker backups" folder. It uses the `drive.file` permission, so it can only see the files it creates. On a new phone, or after clearing Chrome, the empty app offers **Restore from Google Drive**.
  - **Backup file:** Settings → *Backup & restore* → *Download*, *Share…* or *Restore from file*.
- [Privacy policy](https://vsaery.github.io/workout-tracker/privacy.html)

## Development

Requires Node.js 22 or later (CI uses 24).

```sh
npm install
npm run dev        # dev server on http://localhost:5173 (also on your LAN)
npm test           # unit tests (Vitest)
npm run typecheck
npm run build      # production build in dist/
```

Built with React, TypeScript and Vite; Dexie (IndexedDB); vite-plugin-pwa; and hand-made SVG charts. Hash routing keeps it working on any static host.

```
src/
  lib/         pure logic + tests: calculations, dates, backup, snapshots, coach prompt, Google Drive, reminders
  components/  inputs, exercise cards, session editor, chart, update banner, Drive and reminder UI
  screens/     Today/day, History, Progress, Routines, Coach, Settings
  db.ts        database schema (versioned; add migrations, never break old data)
public/        icons, privacy policy, push notification handler (push-sw.js)
worker/        reminder service (Cloudflare Worker): schedule, Web Push, AI-written lines + tests
```

Google Drive backup needs an OAuth **Web** client ID in `src/config.ts`. Its authorized JavaScript origins must include the site's origin and `http://localhost:5173`. With an empty ID, the feature is hidden.

### Reminder service

Phones can't schedule notifications by themselves, so a Cloudflare Worker in `worker/` sends them via Web Push. It runs every 5 minutes, stores records in Workers KV, and writes reminder lines with Workers AI (free tier). The push encryption and signing are written with the built-in Web Crypto API, without extra libraries. Setting it up on a new Cloudflare account:

```sh
cd worker
npm install
npx wrangler login
npx wrangler kv namespace create REMINDERS   # put the id in wrangler.jsonc
npm run vapid-keys                           # public key → wrangler.jsonc and src/config.ts
npx wrangler secret put VAPID_PRIVATE_KEY    # paste the private key; never commit it
npx wrangler deploy                          # then put the workers.dev URL in src/config.ts
```

The worker deploys separately from the app (`npx wrangler deploy` again after changing `worker/`). With `REMINDERS_API_URL` empty in `src/config.ts`, reminders are hidden.

How it schedules: every 5 minutes it works out, in each phone's own time zone, which reminders are due. A reminder may still go out up to 12 minutes late (Cloudflare sometimes runs the timer late); older ones are logged as missed. Sent reminder ids are remembered so nothing goes out twice. If the push service says a phone's subscription is gone, its record is deleted.

## Releasing

Every push to `main` runs the tests and the build in GitHub Actions and, if both pass, publishes to GitHub Pages.

1. Bump `version` in `package.json` (and the two matching lines in `package-lock.json`).
2. Add a few short release notes for that version at the top of `RELEASES` in `src/lib/whatsNew.ts`. They show in the What's new note after the update; the tests fail without them.
3. Commit and push to `main`.
4. Installed apps show the Update banner within about an hour, or when reopened.

Changes in `worker/` are not part of this: deploy them with `npx wrangler deploy` from `worker/`. Keep the service's API backward compatible, because phones run whatever app version they last updated to.

Data on installed phones is tied to this exact address. Don't rename the repository or the account, and keep database and backup changes backward compatible. [CLAUDE.md](CLAUDE.md) has the full rules.
