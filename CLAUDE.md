# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Streak is an offline-first habit/streak PWA (Svelte 5 + Vite SPA) with an ASP.NET Core (.NET 10) API. The live UI is a PWA on GitHub Pages at `habit.datmai.net`. Habits are stored in the browser and, for signed-in people, synced through `GET /sync` and `POST /sync` (spec: `docs/superpowers/specs/2026-12-22-habit-sync-design.md`). Guests stay local. The API is an API-only modular monolith at `api.habit.datmai.net` with `/healthz`, `/readyz`, password auth, and one SQLite file via Persistence. Identity implements password auth (cookie session for the PWA plus a token API, used by the iPhone widget). Reminders sends a daily Web Push reminder to devices that turned it on in Settings. The UI calls the API for auth and sync (`src/web/src/lib/api.ts`: dev `http://localhost:5042`, production `https://api.habit.datmai.net`). The API `Dockerfile` builds and runs the host only. `pages.yml` and `deploy.yml` deploy on `master` only when their path filters match; both still allow `workflow_dispatch`. `docs/` holds the intended design and is the source of truth for what to build next. Password auth is specified in `docs/superpowers/specs/2026-12-20-backend-password-auth-design.md` and is implemented in `Streak.Modules.Identity`.

## Commands

```bash
# API (from src/api)
dotnet run --project Streak.Api          # default profile → http://localhost:5042 (override with "Urls"; Docker uses 8080)
dotnet test                              # all tests
dotnet test --filter "FullyQualifiedName~HealthzTests.Healthz_returns_ok"   # single test

# Web (from src/web)
npm run dev                              # Vite dev server → API at localhost:5042
npm run build
npm test                                 # vitest
npm run check                            # svelte-check + tsc; CI and pages.yml run this

# iPhone widget
node src/scriptable/build.mjs                         # from repo root: widget.src.js + themes → streak-widget.js
npx vitest run --root ../scriptable                   # from src/web: rules compared with the app's
node src/scriptable/test/server.mjs http://localhost:5042   # from repo root, against a running local API

# Docker (from repo root, API-only)
docker build -t streak:local . && docker run --rm -p 8080:8080 -v streak-data:/app/data streak:local   # GET /healthz, /readyz
```

## Architecture

- **Hosting split (ADR-0013).** The UI deploys to GitHub Pages at `habit.datmai.net` via `pages.yml` (check, test, build, then upload `src/web/dist`). Pages runs on `master` only for `src/web/**` or `pages.yml`. The API deploys to the VPS at `api.habit.datmai.net`. `deploy.yml` runs on `master` only for `src/api/**`, `Dockerfile`, `.dockerignore`, or `deploy.yml`. Docs-only pushes deploy neither. Both workflows still allow `workflow_dispatch`. ADR-0013 still names the API `api.datmai.net`; the live host is `api.habit.datmai.net`.
- **Web layout** (`src/web/src`):
  - `lib/domain`: pure domain (streaks, fires, progress, merge, import/export `transfer`, `persistence`, `actions`). Actions are pure `(doc, now) => doc | {doc, undo}` functions; `streak.test.ts` is driven by the shared `test-vectors/streak.json`. A paused day (`Subject.pauses`) neither breaks nor adds to a streak. A row without `pauses` comes from an older app and is pushed without the field; don't default it to `[]`, which clears the server's list.
  - `lib/store.svelte.ts`: the single runes store. `dispatch(update)` applies an action, persists to localStorage, and re-derives `vm` via `lib/viewModel.ts` (`buildViewModel`). A timer re-ticks at the evening hour (at-risk state) and at midnight. Hash router in `lib/router.svelte.ts` (`#/login`, `#/settings`).
  - `lib/domain/sync.ts` holds the pure client merge rules (server side: `SyncMerge`). `lib/sync.svelte.ts` is the engine: one request at a time, 2.5 s debounce, pull on focus and every minute while visible, flush on hide, retries, account changes, sign-out. A doc without a `sync` field is a guest doc.
  - `store.dispatch` marks changed rows dirty; `store.replace` saves without marking and is only for sync results.
  - `lib/auth.svelte.ts`: `status` is `unknown` when the server can't be reached. Never treat that as signed out.
  - `lib/reminders.svelte.ts`: whether this device gets the daily reminder. `streak.reminders` holds the account it is for; any other account, or none, unsubscribes. `lib/pushEnv.ts` wraps the browser's push APIs for tests. `turnOn` must ask for permission before any `await`, or iPhones refuse. The icon number shows only from the reminder time on.
  - `public/push-worker.js` is imported into the generated service worker and shows the notification. It must always show something, or Safari withdraws permission. It can't read `localStorage`.
  - `lib/api.ts`: `API_BASE`, auth and sync path constants; credentialed `fetch` with `X-Streak-Request` on cookie-mutating routes.
  - `routes/Home.svelte` picks one of five interchangeable layouts: `views/{sun-list,fire-list,tile-grid,focus,heat-rows}`, chosen via `effectiveLayout` in `lib/theme/appearance`. All take the same `ViewProps` (exported from `SunListView.svelte`), so a new action or field must be wired through every view. `vm.habits` leaves paused habits out; they are in `vm.paused`, shown by `views/shared/PausedGroup.svelte`. Sheets and shared widgets live in `lib/ui`.
  - `lib/theme`: theme packs (ADR-0014): schema validation, SVG sanitising, contrast checks, registry, and `appearance` (layout, warn, light/dark), which is also painted by a first-paint script in `index.html`.
- **iPhone widget (`src/scriptable`, ADR-0015).** One script that people paste into the Scriptable app. Spec: `docs/superpowers/specs/2026-12-23-scriptable-widget-design.md`; user guide: `docs/iphone-widget-guide.md`.
  - Edit `widget.src.js`, never `streak-widget.js`, then run `build.mjs`. It fills in the font outlines (`glyphs.mjs`) and the colours from `src/web/src/lib/theme/builtin.ts`. A test fails when the built file is out of date, also after a theme change.
  - It has its own copy of the rules in `lib/domain` (streaks, tick, merge). Change both together; `test/widget.test.mjs` compares them.
  - It uses `/auth/token*` and `/sync`. Pasted scripts can't be updated remotely, so API changes must stay compatible with them.
  - `test/phone.mjs` imitates Scriptable. A new Scriptable call must be added there, and drawing can only be checked on an iPhone.
- **API host (`src/api`).** Modular monolith, one process, one SQLite database:
  - `Streak.Api`: host only. Registers Platform, Persistence, Identity, Sync, Reminders. Runs EF migrations at startup. JWT signing key required (fail-fast if missing or shorter than 32 chars). Data Protection keys on disk (`DataProtection:KeysPath`; production default `/app/data/keys` on the data volume).
  - `Streak.Modules.Platform`: `GET /healthz` (liveness) and `GET /readyz` (readiness).
  - `Streak.Modules.Persistence`: EF Core + SQLite, `AppDbContext`, migrations, readiness probe. Connection string `ConnectionStrings:Default` is required; missing value or migrate failure fails fast. `/readyz` opens SQLite and runs `SELECT COUNT(*) FROM "__EFMigrationsHistory"`.
  - `Streak.Modules.Identity`: password auth—cookie routes (`/auth/register`, `/auth/login`, `/auth/logout`, `/auth/me`) and token routes (`/auth/token/register`, `/auth/token`, `/auth/token/refresh`, `/auth/token/logout`). `GET /auth/me` accepts cookie or Bearer access JWT. Local Development uses `appsettings.Development.json` for the JWT signing key and `data/keys` for Data Protection.
  - `Streak.Modules.Sync`: `GET /sync` (full state, or 204 when unchanged) and `POST /sync` (changed rows plus `baseVersion`; 409 when stale). `SyncMerge` holds the pure merge rules. A habit pushed without `pauses` keeps the stored ones, so apps and widgets from before pauses can't erase them. `ISyncStore` is implemented by `EfSyncStore` in Persistence. `AspNetUsers.SyncVersion` may only change through `ExecuteUpdate`.
  - `Streak.Modules.Reminders`: daily reminder by Web Push (spec: `docs/superpowers/specs/2026-12-25-daily-reminder-design.md`). Routes `GET /reminders`, `POST /reminders`, `POST /reminders/device`, `POST /reminders/device/remove`. `ReminderService` runs a pass every 30 s; `ReminderRunner` claims the day before it sends, so a restart never sends twice. `ReminderRules` has its own copy of "finished today" and leaves paused habits out (spec: `docs/superpowers/specs/2026-12-28-pause-habit-design.md`). It is tested against `test-vectors/streak.json`. `Vapid:*` keys are optional: missing or malformed means reminders are off, never a failed start. `PushEndpoint` limits which addresses the server will call; don't loosen it. `IReminderStore` is implemented by `EfReminderStore` in Persistence. `AspNetUsers.TimeZoneId` may only change through `ExecuteUpdate`.
  - Host references modules; modules do not reference the host. Persistence owns the DB file. Development uses `Streak.Api/data/streak.dev.db`; Docker mounts `streak-data` at `/app/data`. Empty `Streak.Api/wwwroot/.gitkeep` is kept so stale `obj/` static-web-asset manifests from earlier builds do not throw; the API serves no static files.
  - VPS `.env` must set `Authentication__Jwt__SigningKey` before deploying an image that includes Identity. See `.env.example`.
  - Litestream and .NET Aspire are deferred.
- **Tests** use `WebApplicationFactory<Program>`. `Program.cs` ends with `public partial class Program;` to make that work, so keep it.
- **CI/CD.** `ci.yml` builds and tests the API, builds, tests and type-checks the web app, and tests the iPhone widget in both jobs (against the built API, and against the app's rules), on PRs and non-main pushes (no path filter). `pages.yml` deploys the UI on `master` when `src/web` or the Pages workflow changes. `deploy.yml` builds a linux/arm64 image, pushes it to GHCR, then SSHes into the VPS to restart it, on `master` when API image/runtime paths change. The VPS job uses Environment `production`; required reviewers are configured in repo Settings, not YAML. Docs-only pushes skip both deploys. `docs/` contains deploy examples (Caddyfile, compose files).
- The default branch is `master`; `ci.yml` runs on other branches. `pages.yml` and `deploy.yml` deploy from `master` when their path filters match. The deploy build runs on the native ARM runner `ubuntu-24.04-arm`.

## Design decisions to respect (see `docs/ADR.md`, `docs/PRD.md`, `docs/SCHEMA.md`)

- **Sync is local-first.** Writes hit local storage/IndexedDB immediately and sync on a ~2–3s debounce, plus flush on `visibilitychange`/`pagehide`. The API is just `GET /sync` (whole state) and `POST /sync` (changed rows), not per-entry CRUD. Rows changed on the device since the last accepted push are "dirty"; for every other row the server wins, and a row missing on the server is dropped.
- **Optimistic concurrency.** `POST /sync` must carry `baseVersion`, which is the server-incremented `syncVersion` (never a client timestamp). A mismatch returns HTTP 409. The client then pulls, reconciles its dirty rows by `UpdatedAt` last-write-wins, and retries. A deleted habit stays deleted whatever the timestamps say.
- **Accounts on a device.** Signing in where other guest habits exist asks before mixing them. Sign-out uploads, then removes the account's habits. Another account's unsent changes are parked under `streak.doc.parked.<accountId>`, never merged.
- **Data model (ADR-0012).** Deletes are tombstones (`DeletedAt`) that merge like any other row. Fires and streaks are derived from entries, not stored. The client decides the calendar day. `Value` and `Goal` are `double` in EF, because SQLite has no real decimal.
- **Storage and ops.** SQLite on a Docker volume (Litestream for backup) rather than Postgres. Secrets live in a `.env` file. Deployment uses Docker Compose behind a shared reverse proxy for HTTPS. Reminders use server-triggered Web Push.
- **Auth** (ADR-0006): password auth is live (cookies + token API). Google OAuth and passkey remain future work.
- **Frontend** is Svelte + Vite with no SvelteKit, and it is an SPA with no SSR (ADR-0001/0007).
- `docs/streak-tracker.html` and `docs/login.html` are standalone prototypes, not part of the build.