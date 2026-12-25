# Streak

Offline-first habit / streak PWA (Svelte 5 + Vite) with an ASP.NET Core (.NET 10) API.

The live UI is a PWA on GitHub Pages at `https://habit.datmai.net`. Habits are always stored in the browser, so the app works offline. When someone signs in, they also sync to their account; guests stay local. The API is a separate API-only host at `https://api.habit.datmai.net`. The UI calls that API for password auth and `GET`/`POST /sync`: cookie routes for the PWA, token routes for the iPhone widget and a future native client. Vite dev talks to `http://localhost:5042`; production builds use `https://api.habit.datmai.net`.

## Layout

```
src/api/                         # .NET modular monolith
  Streak.Api/                    # Host: DI, startup migrate, Map modules
  Streak.Modules.Platform/       # GET /healthz, GET /readyz
  Streak.Modules.Persistence/    # EF Core + one SQLite file, migrations
  Streak.Modules.Identity/       # Password auth (cookies + token API)
  Streak.Modules.Sync/           # GET /sync, POST /sync, merge rules
  Streak.Modules.Reminders/      # Daily reminder (Web Push)
  Streak.Api.Tests/
src/web/                         # Svelte + Vite SPA
src/scriptable/                  # iPhone widget, one script for the Scriptable app
docs/                            # PRD, ADR, schema, specs, guides, deploy examples
```

One process, one SQLite database. Persistence owns the file and migrations. Reminders sends the daily reminder and stays off until push keys are set.

## iPhone widget

See and tick today's habits on the Home Screen, and see progress on the Lock Screen: [how to set it up](docs/iphone-widget-guide.md).

![The app's layouts, with the matching widgets below](docs/images/iphone-widget.png)

## Local development

```bash
# API
cd src/api && ASPNETCORE_ENVIRONMENT=Development dotnet run --project Streak.Api
# GET http://localhost:5042/healthz → ok
# GET http://localhost:5042/readyz → ok  (creates Streak.Api/data/streak.dev.db)
# Auth: signing key and Data Protection keys are in appsettings.Development.json

# Web (separate terminal)
cd src/web && npm run dev
# API_BASE → http://localhost:5042
```

`ConnectionStrings:Default` is required. Development uses `Streak.Api/appsettings.Development.json` (includes `Authentication:Jwt:SigningKey`, min 32 chars). Override the listen URL with `Urls`. Docker listens on 8080.

Auth endpoints (under `/auth`): cookie `POST /register`, `POST /login`, `POST /logout`, `GET /me`; token `POST /token/register`, `POST /token`, `POST /token/refresh`, `POST /token/logout`. Cookie mutating requests need header `X-Streak-Request: 1`.

## Verify

```bash
cd src/api && dotnet test
cd src/web && npm test && npm run build && npm run check
cd src/web && npx vitest run --root ../scriptable    # iPhone widget
```

## Docker

```bash
docker build -t streak:local .
docker run --rm -p 8080:8080 -v streak-data:/app/data streak:local
# GET http://localhost:8080/healthz and /readyz → ok
```

The image publishes the API only. It does not copy the web `dist/` into the API.

Production startup **fails fast** if `Authentication:Jwt:SigningKey` is missing or shorter than 32 characters. On the VPS, set `Authentication__Jwt__SigningKey` in `.env` before deploying this image. Data Protection keys persist at `DataProtection__KeysPath` (default on the volume: `/app/data/keys`).

## Deploy

- UI: `pages.yml` on `master` when `src/web/**` or that workflow changes. Origin stays `habit.datmai.net` (ADR-0013).
- API: `deploy.yml` on `master` when `src/api/**`, `Dockerfile`, `.dockerignore`, or that workflow changes. Image is linux/arm64 on GHCR; the VPS job uses the `production` Environment. Ensure VPS `.env` includes a strong `Authentication__Jwt__SigningKey` and `DataProtection__KeysPath=/app/data/keys`.
- Docs-only pushes deploy neither. Both workflows still allow `workflow_dispatch`.

Litestream and .NET Aspire are deferred. Design docs in `docs/` are the source of truth for the next slices (push, OAuth).

## Credits

- The iPhone widget runs in [Scriptable](https://scriptable.app) by Simon B. Støvring, a free app that runs JavaScript on iOS. Streak is not affiliated with Scriptable.
- The app and the widget use the typeface [Instrument Serif](https://github.com/Instrument/instrument-serif), Copyright 2022 The Instrument Serif Project Authors, under the [SIL Open Font License 1.1](https://openfontlicense.org).
