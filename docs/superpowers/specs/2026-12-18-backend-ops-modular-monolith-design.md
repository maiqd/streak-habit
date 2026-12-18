# Design: Backend ops foundation (modular monolith + SQLite)

**Status:** Draft for review (2026-12-18)  
**Scope:** First real backend slice — modular project layout, single SQLite DB, health/ready, API-only deploy. Not auth, sync, push, Aspire, or Litestream.  
**Related:** ADR-0002, ADR-0003, ADR-0005, ADR-0008, ADR-0009, ADR-0013; `docs/SCHEMA.md`; `docs/PRD.md` phases; inventory in Project store `internal/backend-inventory.md`

## Goal

Stand up a deployable ASP.NET Core API on the VPS with a clear ops story (health, SQLite on a volume, secrets via `.env`) while structuring the solution as a **modular monolith** so Identity, Sync, and Reminders can land without reshaping the host.

## Decisions

| Choice | Decision |
|---|---|
| Runtime | Stay on **C# / ASP.NET Core / .NET 10** in `src/api` |
| Database | **SQLite**, one file on a Docker volume — **one database for the whole app** |
| Backup | **Defer Litestream**; volume path and connection string stay Litestream-ready |
| Aspire | **Defer** (no AppHost / ServiceDefaults in this slice) |
| NoSQL | Rejected for this product (Identity + relational SCHEMA + blob sync fit SQLite/Postgres better; Postgres not chosen for this slice) |
| Hosting split | UI stays on GitHub Pages (`habit.datmai.net`); API becomes **API-only** image (ADR-0013) |
| First success | Ops-first: container healthy, DB file created/migrated, secrets documented — product sync/auth can wait |

## Architecture

One process, multiple module projects. Host wires modules; modules do not reference the host.

```
src/api/
  Streak.sln
  Streak.Api/                      # Host: Program.cs, DI, middleware, config only
  Streak.Modules.Platform/         # /healthz, /readyz
  Streak.Modules.Persistence/      # EF Core + SQLite, AppDbContext, migrations
  Streak.Modules.Identity/         # Shell (no endpoints yet)
  Streak.Modules.Sync/             # Shell (no endpoints yet)
  Streak.Modules.Reminders/        # Shell (no endpoints yet)
  Streak.Api.Tests/                # Host/integration tests
```

### Module rules

- Each module exposes `AddX(IServiceCollection, IConfiguration)` and, when it has HTTP surface, `MapX(IEndpointRouteBuilder)`.
- Modules talk through contracts/interfaces, not each other’s internals.
- **Persistence owns the single SQLite database.** Other modules do not get separate DB files. When Identity/Sync/Reminders gain tables, they contribute entities/configurations into the shared `AppDbContext` ( Persistence still owns migrations and the connection).
- Host references modules; modules never reference `Streak.Api`.

### Why one DB (not DB-per-module)

Cross-cutting needs (user → subjects → entries, `SyncVersion` on the user, push subscriptions) share one consistency and backup story. Separate SQLite files would complicate FKs, migrations, and restore with no deploy/scale benefit in a single-process modular monolith.

## First shippable slice

### In scope

1. Split the solution into the projects above (Identity/Sync/Reminders compile as empty shells with no-op `AddX`).
2. **Persistence:** EF Core SQLite; connection string `ConnectionStrings:Default`.
   - Container default: `Data Source=/app/data/streak.db`
   - Local `dotnet run`: a repo-local or temp path under `src/api` (documented in README/cli).
3. **Startup:** `Database.Migrate()` after build. Missing/invalid connection string or migrate failure → **fail fast** (process exits; do not serve).
4. **First migration:** empty schema is fine — creates the DB file and `__EFMigrationsHistory`. No Subjects/Entries/Identity tables in this slice (those arrive with later modules against the same context).
5. **Platform endpoints:**
   - `GET /healthz` → `200` + plain `ok` (liveness; no DB dependency).
   - `GET /readyz` → `200` when SQLite opens / trivial query succeeds; `503` when DB unavailable.
6. **API-only image:** remove web `dist/` copy from the live Dockerfile path for this work; stop serving static files / SPA fallback from the API (align ADR-0013). Phase-1 Pages deploy unchanged.
7. **Ops docs:** `.env.example` connection string; compose keeps `streak_data` → `/app/data` (see `docs/docker-compose.streak.example.yml`). No Litestream sidecar.

### Out of scope

- Auth (Google / password / passkey), cookies, CORS for Pages
- `GET /sync` / `POST /sync`, client sync loop, guest→account merge
- Web Push / reminder job / VAPID
- Litestream or other continuous backup
- .NET Aspire (AppHost, ServiceDefaults, `aspire publish` Compose)
- Porting streak domain rules to C#
- Per-module test projects (until a module has real behavior)

## Data flow (this slice)

```
Container start
  → Host registers Platform + Persistence (+ shell AddX)
  → Migrate SQLite on volume
  → Map /healthz and /readyz
Proxy (Caddy) → api.datmai.net → streak-api:8080
PWA on Pages → unchanged (localStorage only; no API calls for habits)
```

## Error handling

- Startup/migrate failures: non-zero exit.
- Unhandled request exceptions: default ASP.NET Core behavior (no custom exception middleware in this slice).
- No auth surface yet → no 401/403 product paths.

## Testing

`Streak.Api.Tests` with `WebApplicationFactory<Program>` and a **temp SQLite file** per test run:

| Case | Expect |
|---|---|
| `GET /healthz` | `200`, body `ok` |
| After start | DB file exists; `GET /readyz` → `200` |
| Ready failure | If the DB becomes unusable after start (e.g. test forces a closed/broken connection), `GET /readyz` → `503`. Invalid connection string at startup still **fail-fast** via Migrate (process never listens). |

Keep the existing `Healthz_returns_ok` test; extend rather than replace.

## Deploy / CI impact

- `ci.yml`: still `dotnet build` / `dotnet test` under `src/api` (more projects in the solution; no new workflow required for this slice).
- `deploy.yml`: remains `workflow_dispatch` until operators choose to ship the API-only image; this design does not require turning CD on automatically.
- Dockerfile: publish `Streak.Api` only; **do not** copy `src/web/dist` into `wwwroot` for the API-only image.
- VPS compose: volume `streak_data`, healthcheck on `/healthz`, `env_file` for connection string (and later secrets).

## Explicit non-goals / deferrals

| Item | When to revisit |
|---|---|
| Litestream | Before real synced user data matters |
| Aspire | When local multi-process DX or Compose generation from AppHost is wanted |
| Postgres | Only if single-writer SQLite or VPS ops become a real constraint |
| Full SCHEMA.md tables | With Identity / Sync / Reminders feature slices |

## Success criteria

- `dotnet test` in `src/api` passes with health + ready coverage against temp SQLite.
- `docker build` produces an API-only image; `/healthz` ok; `/readyz` ok with a mounted data volume.
- Solution layout matches the modular tree above; host stays thin.
- No Aspire packages; no Litestream; no sync/auth endpoints.
- PWA on Pages still runs without the API.

## Open points resolved in conversation

- Optimize for ops-first, not sync-first or auth-first.
- C# required; database was discussable → SQLite chosen; Litestream deferred.
- Modular monolith required; **one shared DB**.
- Aspire deferred to keep the slice thin.
