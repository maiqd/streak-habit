# Streak

Offline-first habit / streak PWA (Svelte) + ASP.NET Core API.

## Layout

- `src/api` — .NET 10 solution (`Streak.Api`, `Streak.Api.Tests`)
- `src/web` — Svelte + Vite SPA
- `docs/` — PRD, ADR, schema, deploy examples

## Local development

```bash
# API
cd src/api && ASPNETCORE_ENVIRONMENT=Development dotnet run --project Streak.Api
# GET http://localhost:8080/healthz → ok
# GET http://localhost:8080/readyz → ok  (creates Streak.Api/data/streak.dev.db)

# Web (separate terminal)
cd src/web && npm run dev
```

## Verify

```bash
cd src/api && dotnet test
cd src/web && npm run build && npm run check
```

## Docker

```bash
# Docker (API-only)
docker build -t streak:local .
docker run --rm -p 8080:8080 -v streak-data:/app/data streak:local
```