# Streak — project CLI & session notes

Commands and layout notes for local work. Update after each session.

## Repo layout (locked 2026-09-07)

```
src/api/     # .NET: Streak.sln, Streak.Api, Streak.Api.Tests
src/web/     # Svelte + Vite SPA
docs/        # product docs + examples (not wired CI)
```

Design: `docs/superpowers/specs/2026-09-07-repo-layout-design.md`

## Expected local commands (after scaffold)

```bash
# API
cd src/api && dotnet restore && dotnet build && dotnet test

# Web
cd src/web && npm ci && npm run build && npm run check

# From repo root (once Dockerfile exists)
docker build -t streak .
```

## Session log

| Date | Notes |
|---|---|
| 2026-09-07 | Approved repo layout `src/api` + `src/web`. Design written. No scaffold yet. |
| 2026-09-07 | Implementation plan: `docs/superpowers/plans/2026-09-07-repo-layout-scaffold.md`. |
| 2026-09-07 | SDD scaffold done on `feat/repo-layout-scaffold` (uncommitted). Docker smoke still needs daemon. |
| 2026-09-07 | Ran full stack via Docker: `docker build -t streak:local .` then `docker run -d --name streak -p 8080:8080 streak:local`. Open http://localhost:8080 — `/healthz` → `ok`. Stop: `docker rm -f streak`. |
| 2026-09-07 | PR opened: https://github.com/maiqd/streak-habit/pull/2 (`feat/repo-layout-scaffold` → `master`). |
| 2026-09-07 | Scaffolded src/api + src/web, Dockerfile, .github workflows (layout plan). |
| 2026-12-11 | Focus layout is a card stack. Swipe right or the check button marks the habit done and shows the next one. Swipe left or Skip advances without changing done state. Previous rewinds. ArrowRight and ArrowLeft match those actions. From `src/web`: `npm run dev`, `npm test`, `npm run check`. |
| 2026-12-11 | Added the built-in Tinder theme (`tinder`). Pick it in Settings under Theme. Light uses a blush background, white cards, and a coral accent. Dark uses a warm night palette with a pink accent. |
| 2026-12-11 | Tinder stays on its light palette in both system schemes, so the light look shows even when the system is dark. |
| 2026-12-11 | The Focus card underneath a swipe shows the next habit's done state: a filled circle when it is done, an empty ring when it is not. |
| 2026-12-11 | The under card sizes to its own content so the next habit's circle stays inside the card. |
| 2026-12-11 | A committed Focus swipe flies the card off that side. The next habit appears in place instead of the card sliding back. |
| 2026-12-11 | The Focus stack grows to the under card, so that card stays above the rewind, skip, and done buttons. |
| 2026-12-12 | The under card uses the same name, streak, and circle placement as the current Focus card. |
| 2026-12-12 | A right swipe on Focus marks the habit done immediately and plays the check animation before the card flies away. |
| 2026-12-12 | Brainstormed habit Start + Story: full-screen Start ritual; history-first Habit story sheet. Spec: `docs/superpowers/specs/2026-12-12-habit-start-and-story-design.md`. No implementation yet. |
| 2026-12-12 | Implementation plan for StartHabit + HabitStory: `docs/superpowers/plans/2026-12-12-habit-start-and-story.md`. Awaiting execution choice. |
| 2026-12-12 | StartHabit + HabitStory shipped: Home wired to full-screen Start and Habit story sheet; HabitSheet removed. From `src/web`: `npm test`, `npm run check`. |
| 2026-12-18 | Start habit motion polish: FullScreen exit (`closing` / `sink`) and Amount `.amount-reveal`. Reduced motion closes/reveals instantly. From `src/web`: `npm test`, `npm run check`. |
| 2026-12-18 | Backend brainstorm started: inventory only (no code). Live product is local-only PWA; `src/api` is `/healthz` + static host. Inventory: Project store `internal/backend-inventory.md`. |
| 2026-12-18 | Backend design: ops-first modular monolith, one SQLite DB, Litestream + Aspire deferred. Spec: `docs/superpowers/specs/2026-12-18-backend-ops-modular-monolith-design.md`. No implementation until spec approved. |
| 2026-12-19 | Spec approved. Implementation plan: `docs/superpowers/plans/2026-12-18-backend-ops-modular-monolith.md`. No code until execution mode is chosen. |
| 2026-12-19 | Backend ops slice implemented: modular monolith, SQLite, /healthz + /readyz, API-only Docker. From `src/api`: `dotnet test`. From repo root: `docker build -t streak:local .` then `docker run --rm -p 8080:8080 -v streak-data:/app/data streak:local`. |
| 2026-12-19 | `/readyz` now runs `SELECT COUNT(*) FROM "__EFMigrationsHistory"` after connect; corrupt DB returns 503. Local `dotnet run` is http://localhost:5042; Docker stays 8080. |
| 2026-12-20 | Password-auth design drafted (no implementation). Spec: `docs/superpowers/specs/2026-12-20-backend-password-auth-design.md`. Cookie session for the PWA, token API for a future native client, 90-day sliding sessions. Habits stay local. |
| 2026-12-20 | Synced root `README.md` and `CLAUDE.md` with the modular monolith: Pages UI, API-only host, module projects, `/healthz` + `/readyz`, path-filtered deploys. Auth still unimplemented. |
| 2026-12-20 | Password-auth spec: Decisions now explain cookie flags `HttpOnly`, `Secure`, and `SameSite=Lax`. |
| 2026-12-20 | Spec approved. Implementation plan: `docs/superpowers/plans/2026-12-20-backend-password-auth.md`. No code until execution mode is chosen. |
| 2026-12-20 | Auth plan/spec: EF mapping uses Fluent API, one `IEntityTypeConfiguration<T>` file per entity. |
| 2026-12-20 | Password auth implemented. Cookie routes for the PWA; token routes for a future native client. Habits still local (no `/sync`). Local API `http://localhost:5042` with JWT key in `appsettings.Development.json`; `npm run dev` uses that origin. Production UI calls `https://api.habit.datmai.net`. VPS `.env` needs `Authentication__Jwt__SigningKey` and `DataProtection__KeysPath=/app/data/keys`. From repo: `dotnet test src/api`; `cd src/web && npm test && npm run check`. |
| 2026-12-23 | Habit sync implemented in the web app. Guests stay local. Before releasing it: `curl -s -o /dev/null -w '%{http_code}' https://api.habit.datmai.net/sync` prints `401`, and an off-VPS backup of the SQLite file exists. |
