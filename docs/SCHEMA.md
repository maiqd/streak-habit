# Database Schema — Streak (ASP.NET Core + EF Core + ASP.NET Core Identity)

**Last updated:** 2026-12-09

## 1. Conventions

- **SQLite types.** The column types below are written SQL Server–style for readability. On SQLite (ADR-0003) they map as: `nvarchar`/`string` → `TEXT`, `uniqueidentifier` → `TEXT`, `datetime2`/`date`/`time` → `TEXT` (ISO 8601), `bit`/`tinyint`/`int`/`bigint` → `INTEGER`, and `decimal(10,2)` → `REAL`, rounded to 2 dp on write (ADR-0012). Map these as `double` in EF Core, not `decimal`.
- **Soft deletes.** `Subjects` and `Entries` have a nullable `DeletedAt` (ADR-0012); every read filters `DeletedAt IS NULL`.

- **Identity tables** (`AspNetUsers`, `AspNetRoles`, `AspNetUserClaims`, `AspNetUserLogins`, `AspNetUserTokens`, `AspNetRoleClaims`, `AspNetUserRoles`) are the default EF Core Identity scaffold — reused as-is, not reinvented. `ApplicationUser : IdentityUser` is extended with a small number of app-specific columns (see §2.1) rather than creating a separate "profile" table, since the 1:1 relationship needs nothing more than a few extra columns.
- Identity's primary keys are `string` (a GUID stored as text), per the default `IdentityUser` template. All custom tables use `Guid` (`uniqueidentifier` in SQL Server, `TEXT` in SQLite) primary keys, and foreign keys to Identity users are `string` to match `AspNetUsers.Id` exactly.
- Every custom table that participates in sync (ADR-0002) carries `UpdatedAt` for last-write-wins reconciliation.
- Roles/claims/logins/tokens exist because Identity scaffolds them by default; the app doesn't currently assign custom roles (single-tier user model) but the tables are kept for future use (e.g. an "admin" role) at no extra cost.

## 2. Tables

### 2.1 `AspNetUsers` (Identity default + app extensions)

Default Identity columns (unchanged): `Id`, `UserName`, `NormalizedUserName`, `Email`, `NormalizedEmail`, `EmailConfirmed`, `PasswordHash`, `SecurityStamp`, `ConcurrencyStamp`, `PhoneNumber`, `PhoneNumberConfirmed`, `TwoFactorEnabled`, `LockoutEnd`, `LockoutEnabled`, `AccessFailedCount`.

App-specific additions on `ApplicationUser`:

| Column | Type | Notes |
|---|---|---|
| `TimeZoneId` | `nvarchar(64)`, nullable | IANA timezone id; used to time reminders (see PRD §9, Day boundary). Refreshed by sync and by devices with reminders on. `PropertySaveBehavior.Ignore`, like `SyncVersion`. |
| `CreatedAt` | `datetime2` | Account creation timestamp. |
| `SyncVersion` | `bigint`, default `0` | Monotonic counter, incremented atomically by the server on every accepted `POST /sync`. Powers the optimistic-concurrency check that prevents a stale device flush from overwriting newer changes (ADR-0002) — never set from client input. |

### 2.2 `AspNetRoles`, `AspNetRoleClaims`, `AspNetUserRoles`, `AspNetUserClaims`, `AspNetUserLogins`, `AspNetUserTokens`

Unmodified Identity defaults, reused directly:

- `AspNetRoles`: `Id`, `Name`, `NormalizedName`, `ConcurrencyStamp`.
- `AspNetRoleClaims`: `Id`, `RoleId` (FK → `AspNetRoles.Id`), `ClaimType`, `ClaimValue`.
- `AspNetUserRoles`: `UserId` (FK → `AspNetUsers.Id`), `RoleId` (FK → `AspNetRoles.Id`) — composite PK, join table for the many-to-many user↔role relationship.
- `AspNetUserClaims`: `Id`, `UserId` (FK), `ClaimType`, `ClaimValue`.
- `AspNetUserLogins`: `LoginProvider`, `ProviderKey` (composite PK), `ProviderDisplayName`, `UserId` (FK) — this is where Google OAuth's external login record lives (`LoginProvider = "Google"`).
- `AspNetUserTokens`: `UserId`, `LoginProvider`, `Name` (composite PK), `Value` — used internally by Identity (e.g. external login tokens); WebAuthn/passkey credentials are stored in Identity's own passkey table, **not** here (see §2.6).

### 2.3 `Subjects`

| Column | Type | Notes |
|---|---|---|
| `UserId` | `string(450)`, PK part 1, FK → `AspNetUsers.Id` | The key is (`UserId`, `Id`), so the same habit id can exist in two accounts. |
| `Id` | `string(64)`, PK part 2 | Text, created by the client. |
| `Name` | `nvarchar(60)` | |
| `Type` | `tinyint` | `0 = Check`, `1 = Quantity`. Mapped to a C# enum via `HasConversion`. |
| `Unit` | `nvarchar(12)`, nullable | Only meaningful when `Type = Quantity`. |
| `SortOrder` | `int` | User-controlled ordering (reorder feature). |
| `CreatedAt` | `datetime2` | |
| `UpdatedAt` | `datetime2` | Used for sync reconciliation (ADR-0002). |
| `DeletedAt` | `datetime2`, nullable | Tombstone; set on delete (ADR-0012). Purged after 90 days. |

Goal changes apply going forward only, so each subject keeps a goal history in `SubjectGoals`: (`UserId`, `SubjectId`, `EffectiveFrom`) as the key, plus a nullable `Goal` (`double`). The history travels with its subject as `goalHistory` and is replaced as a set. A day only counts toward the streak once `Value` reaches the goal in effect that day, if there is one.

Pauses work the same way, in `SubjectPauses`: (`UserId`, `SubjectId`, `StartsOn`) as the key, plus a nullable `EndsOn`. `EndsOn` is the day of resuming and is not paused; null means the pause is running. They travel as `pauses` (`{ from, to }`). A pushed habit without `pauses` comes from an app that does not know about them, so the stored ones are kept; an empty list clears them.

Fires, milestones and best streak are not stored: they are derived from `Entries` (ADR-0012).

**Indexes:** `IX_Subjects_UserId_SortOrder` (composite, supports ordered list retrieval).

### 2.4 `Entries`

One row per subject per logged (or fire-filled) day.

| Column | Type | Notes |
|---|---|---|
| `UserId` | `string(450)`, PK part 1 | |
| `Id` | `string(64)`, PK part 2 | Text, created by the client. |
| `SubjectId` | `string(64)`, FK (`UserId`, `SubjectId`) → `Subjects` | `ON DELETE CASCADE` for the eventual hard purge; a user-initiated delete tombstones the subject and its entries instead (per PRD §7.1, ADR-0012). |
| `Date` | `date` | The calendar day this entry represents (in the subject owner's timezone). |
| `Value` | `double`, nullable | `1` for a completed check-type day; the logged number for quantity types. `NULL` when `IsFireFilled = true` and no real value was logged. |
| `IsFireFilled` | `bit`, default `0` | `true` if this day was covered by spending a fire rather than a real log. |
| `CreatedAt` | `datetime2` | |
| `UpdatedAt` | `datetime2` | Sync reconciliation. |
| `DeletedAt` | `datetime2`, nullable | Tombstone for a cleared entry (ADR-0012). |

**Constraints:** partial unique index on (`UserId`, `SubjectId`, `Date`) `WHERE DeletedAt IS NULL` — one live entry per subject per day; tombstones for the same day may coexist with it (ADR-0012).

### 2.5 `PushSubscriptions`

One row per device/browser a user has enabled reminders on (ADR-0004 — subscriptions are per device, not per user).

| Column | Type | Notes |
|---|---|---|
| `Id` | `uniqueidentifier` PK | |
| `UserId` | `string(450)` FK → `AspNetUsers.Id` | |
| `Endpoint` | `nvarchar(2048)` | The push service URL returned by `pushManager.subscribe()`. |
| `P256dh` | `nvarchar(200)` | Public key from the subscription, used to encrypt the push payload. |
| `Auth` | `nvarchar(100)` | Auth secret from the subscription. |
| `CreatedAt` | `datetime2` | |
| `LastSeenAt` | `datetime2` | Updated whenever the device registers again. At 10 devices, the one unseen longest makes room for a new one. |

**Constraints:** unique index `UX_PushSubscriptions_Endpoint` — a given browser subscription endpoint is only ever stored once.

### 2.5a `ReminderSettings`

One row per account that has ever set up reminders. Reminders are on for a device when it has a row in `PushSubscriptions`. This is a separate table because Identity's user updates write every column and could undo `LastHandledDate`.

| Column | Type | Notes |
|---|---|---|
| `UserId` | `string(450)` PK, FK → `AspNetUsers.Id` | Cascades. |
| `Time` | `time` | Local time of the daily reminder. Starts at 20:00. |
| `LastHandledDate` | `date`, nullable | The last local day that was checked, sent or not. Set before sending, so a restart never sends twice. |

### 2.6 `AspNetUserPasskeys` (Identity built-in, .NET 10+)

As of .NET 10, ASP.NET Core Identity has **built-in passkey (WebAuthn) support** — no custom credential table or third-party library is needed for this app's requirements (see ADR-0006). When `AddEntityFrameworkStores<ApplicationDbContext>()` is used with a recent Identity package version, EF Core scaffolds a passkey store table automatically, roughly:

| Column | Type | Notes |
|---|---|---|
| `UserId` | `string(450)` FK → `AspNetUsers.Id` | |
| `CredentialId` | `varbinary(max)` | The WebAuthn credential ID, unique per passkey. |
| `PublicKey` | `varbinary(max)` | Stored public key used to verify future sign-in assertions. |
| `Name` | `nvarchar` | User-friendly label (e.g. "My iPhone"), settable post-registration. |
| `SignCount` | `int` | Signature counter, used to detect cloned-authenticator replay attacks. |
| `IsBackedUp` | `bit` | Whether the passkey provider reports this credential as backed up/synced. |
| `IsUserVerified` | `bit` | Whether the authenticator performed user verification (biometric/PIN) at registration. |
| `CreatedAt` | `datetime2` | |

This table is managed entirely by Identity's `UserManager.AddOrUpdatePasskeyAsync` — the app does not write migrations or repository code for it directly, only calls the `SignInManager`/`UserManager` APIs (`MakePasskeyCreationOptionsAsync`, `PerformPasskeyAttestationAsync`, `MakePasskeyRequestOptionsAsync`, `PasskeySignInAsync`) from its own two thin endpoints (creation-options + registration-submit, request-options + sign-in-submit).

**Requirements carried into implementation (not schema, but worth noting here):** all passkey operations require HTTPS (satisfied by ADR-0005); `IdentityPasskeyOptions.ServerDomain` should be set explicitly; Identity does not validate attestation statements by default (acceptable for this app's threat model).

A third-party library (`Fido2NetLib`) remains available for apps needing full general-purpose WebAuthn support beyond Identity's authentication-scoped implementation, but is not required here.

## 3. Relationship Summary

- One `AspNetUser` → many `Subjects` (owns).
- One `Subject` → many `Entries` (has), cascade delete.
- One `AspNetUser` → many `PushSubscriptions` (registers).
- One `AspNetUser` → many `AspNetUserPasskeys` (Identity built-in, .NET 10+).
- One `AspNetUser` → many `AspNetUserClaims`, `AspNetUserLogins`, `AspNetUserTokens` (Identity defaults).
- One `AspNetRole` → many `AspNetRoleClaims`.
- `AspNetUser` ↔ `AspNetRole`: many-to-many via `AspNetUserRoles`.

## 4. Notes on sync (ADR-0002) and fire logic

- The server treats `Subjects` and `Entries` as the source of truth. Fires and streaks are derived from entries by the same deterministic function on client and server (ADR-0012), so nothing derived is stored or trusted from the client.
- `POST /sync` accepts the changed rows (subjects and entries, each with `UpdatedAt`) plus `accountId` and `baseVersion`, upserts rows (including tombstones) where the incoming `UpdatedAt` is newer, never revives a deleted subject, refreshes `TimeZoneId`, and returns only the rows whose stored result differs from what was sent.
- **Concurrency check implementation:** do the compare-and-increment of `AspNetUsers.SyncVersion` as a single atomic statement rather than a separate read-then-write (which would itself have a race window), e.g. `UPDATE AspNetUsers SET SyncVersion = SyncVersion + 1 WHERE Id = @userId AND SyncVersion = @baseVersion`. Zero rows affected means the base version was stale — return `409 Conflict` without touching `Subjects`/`Entries` at all; one row affected means the write proceeds (within the same transaction) and the new `SyncVersion` is returned to the client for its next sync. `SyncVersion` is mapped with `PropertySaveBehavior.Ignore`, because Identity's own user updates write every column and would otherwise roll it back.
