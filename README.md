# Streak

Offline-first habit / streak PWA (Svelte 5 + Vite) with an ASP.NET Core (.NET 10) API.

The live UI is a local-only PWA on GitHub Pages at `https://habit.datmai.net`. Habits stay in the browser. The API is a separate API-only host at `https://api.habit.datmai.net`. The UI does not call the API yet.

## Layout

```
src/api/                         # .NET modular monolith
  Streak.Api/                    # Host: DI, startup migrate, Map modules
  Streak.Modules.Platform/       # GET /healthz, GET /readyz
  Streak.Modules.Persistence/    # EF Core + one SQLite file, migrations
  Streak.Modules.Identity/       # Shell (no auth endpoints yet)
  Streak.Modules.Sync/           # Shell
  Streak.Modules.Reminders/      # Shell
  Streak.Api.Tests/
src/web/                         # Svelte + Vite SPA
docs/                            # PRD, ADR, schema, specs, deploy examples
```

One process, one SQLite database. Persistence owns the file and migrations. Identity, Sync, and Reminders compile as empty modules until their slices land.

## Local development

```bash
# API
cd src/api && ASPNETCORE_ENVIRONMENT=Development dotnet run --project Streak.Api
# GET http://localhost:5042/healthz → ok
# GET http://localhost:5042/readyz → ok  (creates Streak.Api/data/streak.dev.db)

# Web (separate terminal)
cd src/web && npm run dev
```

`ConnectionStrings:Default` is required. Development uses `Streak.Api/appsettings.Development.json`. Override the listen URL with `Urls`. Docker listens on 8080.

## Verify

```bash
cd src/api && dotnet test
cd src/web && npm test && npm run build && npm run check
```

## Docker

```bash
docker build -t streak:local .
docker run --rm -p 8080:8080 -v streak-data:/app/data streak:local
# GET http://localhost:8080/healthz and /readyz → ok
```

The image publishes the API only. It does not copy the web `dist/` into the API.

## Deploy

- UI: `pages.yml` on `master` when `src/web/**` or that workflow changes. Origin stays `habit.datmai.net` (ADR-0013).
- API: `deploy.yml` on `master` when `src/api/**`, `Dockerfile`, `.dockerignore`, or that workflow changes. Image is linux/arm64 on GHCR; the VPS job uses the `production` Environment.
- Docs-only pushes deploy neither. Both workflows still allow `workflow_dispatch`.

Litestream and .NET Aspire are deferred. Design docs in `docs/` are the source of truth for the next slices (password auth spec is drafted, not implemented).
