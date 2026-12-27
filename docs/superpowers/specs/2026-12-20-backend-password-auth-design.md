# Design: Password auth (cookie PWA + token API)

**Status:** Approved (2026-12-20)  
**Scope:** First product API slice after the ops foundation. Password register/login/logout, long-lived PWA cookie session, and a parallel token API for a future native client. Habits stay local. No sync, Google, passkey, email, or reminders.  
**Related:** ADR-0006, ADR-0008, ADR-0011, ADR-0013; `docs/SCHEMA.md`; `docs/PRD.md` phase 2; ops spec `docs/superpowers/specs/2026-12-18-backend-ops-modular-monolith-design.md`

## Goal

Let a person create an account and stay signed in on the installed PWA without logging in again on ordinary reopen. Prove the Pages ↔ API cookie path. Issue access + refresh tokens so a later iOS/Mac client can use the same accounts. Do not upload habits in this slice.

## Decisions

| Choice | Decision |
|---|---|
| First ship | Password auth on the live PWA. Habits stay in `localStorage`. |
| Signup | Open. Anyone may register. |
| Identifier | Email + password only. |
| Email confirm | Skipped. Register signs the user in immediately. |
| Password reset | Deferred. No mail provider in this slice. |
| UI origin | `https://habit.datmai.net` (GitHub Pages) |
| API origin | `https://api.habit.datmai.net` (live Caddy host; ADR-0013 still says `api.datmai.net`) |
| PWA session | ASP.NET Identity application cookie: `HttpOnly`, `Secure` in Production, `SameSite=Lax` (see Cookie flags) |
| Native-ready session | Short-lived access JWT + refresh token |
| Endpoint split | Cookie routes never return tokens. Token routes never set the auth cookie. |
| Session length | Cookie and refresh token: **90 days, sliding on use**. Access JWT: **15 minutes**. |
| CSRF | Cookie writes require header `X-Streak-Request: 1` |
| Data Protection | Persist keys on the data volume. Certificate protection deferred. |
| Litestream / Aspire | Still deferred |

### Cookie flags

These three flags are why the PWA can stay signed in without putting the session in JavaScript.

| Flag | Meaning | Why this slice uses it |
|---|---|---|
| `HttpOnly` | The browser stores the cookie and sends it on requests. Page JavaScript cannot read it (`document.cookie` does not see it). | An XSS bug on the Pages app cannot copy the session out of the cookie. The PWA never needs to read the cookie; `fetch(..., { credentials: 'include' })` attaches it. |
| `Secure` | The browser sends the cookie only on HTTPS. | Production UI and API are HTTPS (`habit.datmai.net`, `api.habit.datmai.net`). Local `dotnet run` is `http://localhost:5042`, so Development sets `Secure = false`. |
| `SameSite=Lax` | The browser sends the cookie on same-site requests. It withholds the cookie on most cross-site POSTs from another site. | `habit.datmai.net` and `api.habit.datmai.net` share `datmai.net`, so they are **same-site** and different **origins**. Lax lets the Pages app call the API with the cookie. `SameSite=None` is unnecessary here and would send the cookie on more cross-site requests. CORS still applies because the origins differ. |

Host-only (no `Domain=` attribute): the cookie belongs to `api.habit.datmai.net` only. The Pages origin never stores it.

`SameSite=Lax` does not replace the CSRF header. Another `*.datmai.net` site would still be same-site. Cookie writes still require `X-Streak-Request: 1`.

## Architecture

Modular monolith stays as today. Persistence still owns the single SQLite file and migrations. Identity gains real behavior. Sync and Reminders stay shells.

```
src/api/
  Streak.Api/                 # Host: DI, CORS, auth middleware, Map modules
  Streak.Modules.Platform/    # /healthz, /readyz (unchanged)
  Streak.Modules.Persistence/ # AppDbContext, migrations, ApplicationUser + RefreshToken
  Streak.Modules.Identity/    # Register/login/logout/me + token routes
  Streak.Modules.Sync/        # Shell
  Streak.Modules.Reminders/   # Shell
```

### Module rules

- `Streak.Modules.Persistence` references `Streak.Modules.Identity` so `AppDbContext` can be `IdentityDbContext<ApplicationUser>`. Identity does **not** reference Persistence (no project cycle).
- `ApplicationUser` and `RefreshToken` live in Persistence. Identity uses `UserManager<ApplicationUser>` and `SignInManager<ApplicationUser>`.
- Identity defines `IRefreshTokenStore`. Persistence implements it against `AppDbContext`. `AddPersistence` registers the DbContext, Identity EF stores (`AddEntityFrameworkStores<AppDbContext>`), and `IRefreshTokenStore`. `AddIdentityModule` registers Identity, cookie/JWT options, validators, and endpoint mapping only.
- Host registration order: `AddPersistence` then `AddIdentityModule`. Identity exposes `MapIdentityModule`. Host calls `MapIdentityModule` next to `MapPlatform`. JWT bearer authentication is registered so `/auth/me` can accept either scheme.
- Request validation uses FluentValidation. Mapping from request DTOs to Identity calls uses static methods on the DTO or a dedicated mapper type.
- Magic strings (header name, cookie scheme, CORS policy name, claim types) are constants.
- EF mapping uses the Fluent API only. Each entity has its own `IEntityTypeConfiguration<T>` file. `AppDbContext.OnModelCreating` calls `base.OnModelCreating` and `ApplyConfigurationsFromAssembly`. Do not put entity mapping inline in `AppDbContext`. Do not use data annotations for table mapping.

### Why Persistence holds the user types

`IdentityDbContext<ApplicationUser>` must see `ApplicationUser`. If Identity referenced Persistence and Persistence referenced Identity, the solution would cycle. Persistence owning entities matches “one DbContext, modules contribute tables.”

## Data

New EF migration on the shared SQLite database:

- Default Identity tables (`AspNetUsers`, roles, claims, logins, tokens, and the .NET 10 passkey table Identity scaffolds).
- `ApplicationUser : IdentityUser` adds `CreatedAt` (UTC). `UserName` is set to the normalized email so Identity’s username key stays unique.
- `EmailConfirmed` is set `true` on register.
- `RefreshTokens`: `Id` (GUID), `UserId`, `TokenHash` (SHA-256 of the raw refresh token), `ExpiresAt`, `CreatedAt`, `RevokedAt` nullable, `ParentId` nullable (the token it replaced). Unique index on `TokenHash`. Index on `UserId`.

Out of this migration: `TimeZoneId`, `RemindersEnabled`, `ReminderTime`, `SyncVersion`, `Subjects`, `Entries`, `PushSubscriptions`. Those land with sync and reminders.

SCHEMA.md stays the long-term target. This slice implements the Identity subset plus `RefreshTokens`.

## HTTP surface

JSON request/response. Cookie routes are for the PWA. Token routes are for tests now and a native app later. The PWA never stores JWTs.

### Cookie routes (PWA)

| Method | Path | Auth | Result |
|---|---|---|---|
| `POST` | `/auth/register` | none | Create user, set application cookie, `200` `{ "email": "..." }` |
| `POST` | `/auth/login` | none | Set application cookie, `200` `{ "email": "..." }` |
| `POST` | `/auth/logout` | cookie | Clear cookie, `204` |
| `GET` | `/auth/me` | cookie | `200` `{ "email": "..." }` or `401` |

Cookie register/login/logout require `X-Streak-Request: 1`. Missing header → `400`.

`POST` bodies:

```json
{ "email": "you@example.com", "password": "..." }
```

### Token routes (future native + tests)

| Method | Path | Auth | Result |
|---|---|---|---|
| `POST` | `/auth/token/register` | none | Create user, `200` `{ "accessToken", "refreshToken", "expiresIn", "email" }` |
| `POST` | `/auth/token` | none | Same token payload |
| `POST` | `/auth/token/refresh` | refresh token body | Rotate refresh token, new access + refresh |
| `POST` | `/auth/token/logout` | refresh token body | Revoke that refresh token, `204` |

`expiresIn` is access-token lifetime in seconds (`900`).

Refresh body: `{ "refreshToken": "..." }`.

Token routes do **not** require `X-Streak-Request`. They do not read or write the auth cookie.

`GET /auth/me` accepts **either** a valid application cookie **or** `Authorization: Bearer <accessToken>`.

### Unchanged

`GET /healthz`, `GET /readyz`. No `/sync`.

## Cookies, CORS, CSRF

- Application cookie flags: see **Cookie flags** under Decisions. Host-only on the API host (no `Domain=` attribute). Persistent (`IsPersistent = true`). `ExpireTimeSpan` = 90 days. `SlidingExpiration = true`.
- Local Development: `Secure = false` so `http://localhost:5042` works. CORS allows `http://localhost:5173`.
- Production CORS: allow origin `https://habit.datmai.net` only, with credentials. No wildcard.
- Browser `fetch` uses `credentials: 'include'`.
- Data Protection keys persist to `/app/data/keys` in the container and `src/api/data/keys` for local `dotnet run`. Same volume as the SQLite file. No `ProtectKeysWithCertificate` in this slice.
- JWT signing key: `Authentication:Jwt:SigningKey` (env `Authentication__Jwt__SigningKey`). Missing or shorter than 32 characters → process fails fast at startup, same class of failure as a missing connection string.
- Access JWT claims: `sub` = user id, `email`. Issuer `streak-api`. Audience `streak-clients`.

Same-site (`habit.datmai.net` and `api.habit.datmai.net` under `datmai.net`) lets `SameSite=Lax` send the cookie on credentialed `fetch`. CORS still applies because the origins differ.

## Session lifetime

- PWA: after register or login, closing and reopening the installed app keeps the user signed in for 90 days of activity. Each authenticated `/auth/me` (app open, Settings) slides the cookie.
- Native later: store refresh token in the platform secure store. Access JWT expires in 15 minutes; the client calls `/auth/token/refresh`. Each successful refresh issues a new refresh token, revokes the previous one, and sets the new refresh expiry to now + 90 days.
- Lost answers (added 2026-12-27): a replaced refresh token keeps working for 24 hours, but only until one of its replacements is used or signed out. Otherwise a device that never received the answer would be signed out. Each refresh token stores the one it replaced in `ParentId`. The cost is that a stolen old token also works in that window. Signing out ends the token, its replacements, and others issued for the same lost answer.
- Sign out ends the session immediately.
- Changing `SecurityStamp` (future password change) invalidates cookies. This slice has no password-change endpoint.

Clearing site data, or iOS evicting a non-installed Safari tab, can still drop the cookie. That is a platform limit, not an idle timeout.

## PWA UI

API base URL: `https://api.habit.datmai.net` in production builds. Local Vite: `http://localhost:5042`. One constant in the web client.

### Login (`#/login`)

- Enable email and password fields.
- Primary actions: **Sign in** and **Create account**, both on the same form.
- Google and passkey stay visible and disabled.
- Remove “Accounts coming soon”.
- Keep **Use without login**.
- Success → `#/`.
- If `GET /auth/me` already returns 200, `#/login` redirects to `#/`.

### Settings (`#/settings`)

- Signed out: keep **Sign in** (goes to `#/login`). Copy may still say habits live on this device.
- Signed in: show the email and **Sign out**. Sign out calls `POST /auth/logout` with credentials and the CSRF header, then returns to signed-out Settings.

### App start

- Call `GET /auth/me` with credentials. Failure or network error → treat as signed out. Habit tracking still works offline from `localStorage`.
- Do not block first paint of Home on `/auth/me`.

Guest mode remains valid. Signing in does not upload or merge habits.

## Error handling

| Case | Status | Body / UI |
|---|---|---|
| Validation (bad email, short password) | `400` | `{ "error": "<message>" }` |
| Missing CSRF header on cookie write | `400` | `{ "error": "Missing request header." }` |
| Duplicate email on register | `409` | `{ "error": "An account with this email already exists." }` |
| Wrong email or password | `401` | `{ "error": "Email or password is incorrect." }` |
| `/auth/me` with no/invalid session | `401` | `{ "error": "Unauthorized." }` |
| Refresh token missing, expired, or revoked | `401` | `{ "error": "Unauthorized." }` |
| Unexpected server error | `500` | default ASP.NET behavior |

Login always returns the same 401 text for unknown email and wrong password.

Password rules: minimum 8 characters. No extra composition rules in this slice.

Lockout: Identity defaults (lock after repeated failures). Locked account login returns the same 401 text.

## Testing

### API (`Streak.Api.Tests`, temp SQLite)

- Register cookie: `200`, `Set-Cookie` present, `/auth/me` returns the email.
- Login cookie: same.
- Login without CSRF header: `400`.
- Duplicate register: `409`.
- Bad password: `401`.
- Logout: `/auth/me` then `401`.
- CORS preflight from `https://habit.datmai.net` allows credentials and `X-Streak-Request`.
- Token register/login: JSON tokens, **no** auth `Set-Cookie`.
- `/auth/me` with Bearer access token: `200`.
- Refresh rotates: the new pair works, and the old refresh token gets `401` once the new one is used, after 24 hours, or after sign-out.
- Token logout revokes refresh.
- Startup fails when JWT signing key is missing.

Keep existing health/ready tests.

### Web (`src/web`)

- Login: fields enabled; Google/passkey still disabled; Use without login still goes home.
- Login: successful sign-in navigates home (mock `fetch`).
- Login: API error shows the message.
- Settings: signed-in state shows email and Sign out; Sign out returns to Sign in.
- `npm run check` stays clean.

## Deploy / config

`.env.example` adds:

```
Authentication__Jwt__SigningKey=
DataProtection__KeysPath=/app/data/keys
```

VPS `.env` must set a real signing key before this image is deployed. Compose already mounts `streak_data` at `/app/data`; keys live under that mount.

Pages deploy stays path-filtered to `src/web/**`. API deploy stays path-filtered to `src/api/**` and Docker files. A full first-ship merge touches both, so both workflows run.

Manual check after deploy: register on `https://habit.datmai.net`, confirm Settings shows the email, close the PWA, reopen, still signed in, Sign out.

## Out of scope

- `GET /sync` / `POST /sync`, guest→account merge
- Google OAuth, passkeys (ADR-0013 passkey origin spike waits)
- Email confirmation, password reset, any mail sender
- Reminders, VAPID, `/quick`, badge
- Native iOS/Mac app UI
- Litestream, Aspire, Data Protection certificate
- Porting streak rules to C#

## Success criteria

- A new user can register with email/password on the live Pages origin and stay signed in across PWA restart for the 90-day sliding window.
- Sign out from Settings ends the cookie session.
- Use without login still works; habits remain local.
- Token register/login/refresh/logout work in API tests and set no auth cookie.
- `dotnet test` and `npm test` / `npm run check` pass.
- No sync or reminder endpoints.

## Open points resolved in conversation

- Phase 2 starts with auth, not sync or reminders.
- Password first; Google and passkey later.
- Dual session model now: cookie for PWA, tokens for a future native client.
- Sessions last: 90-day sliding cookie and refresh token; 15-minute access JWT.
- Canonical API host is `api.habit.datmai.net`.
