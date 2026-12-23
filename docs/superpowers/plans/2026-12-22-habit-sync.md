# Habit sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** Spec approved 2026-12-22. In progress.

**Goal:** Sync a signed-in person's habits across devices through `GET /sync` and `POST /sync`, without ever blocking logging or mixing accounts.

**Architecture:** The PWA keeps a list of rows it has not uploaded, saved inside the habit document, and pushes only those with the last known server version. The server checks and bumps a per-user version atomically, merges row by row, and returns anything it changed. Merge rules are pure functions on both sides; a small engine on the client owns timing, retries and account changes.

**Tech Stack:** .NET 10, EF Core SQLite `10.0.16`, FluentValidation `12.2.0`, xUnit; Svelte 5, TypeScript, Vitest. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-22-habit-sync-design.md`

## Global Constraints

- Two pull requests: Tasks 1 to 4 (API, together with the spec and this plan), then Tasks 5 to 10 (web and docs). The web one merges after `/sync` answers `401` in production.
- Persistence owns entities and migrations. Sync must not reference Persistence. Fluent API only, one `IEntityTypeConfiguration<T>` file per entity, no data annotations for mapping.
- Error bodies are `{ "error": "<message>" }` with the spec's exact strings, as constants.
- `POST /sync` requires `X-Streak-Request: 1`. Sync responses send `Cache-Control: no-store`.
- Limits: id 1 to 64 characters, name 60, unit 12, dates from 2000-01-01, values 0 to 1,000,000, goals above 0 or null.
- Tombstones live 90 days. Debounce 2,500 ms. `keepalive` only when the body is at most 60,000 bytes. Retries at 5 s, 30 s, 2 min, then every 5 min. At most 3 pushes per `409` run.
- Conflict tie-breaks: newer `updatedAt`, then larger id by ordinal comparison.
- `schemaVersion` stays 1. Guest behaviour does not change.
- Keep `public partial class Program;`. `dotnet-ef` version `10.0.16`. Run commands from the repo root.
- Every task ends with a commit of its own files only.

## Review Focus

1. A device with a slow clock edits a row it just pulled: the edit must survive (Task 5, `slow clock`).
2. The server saves a push but the reply never arrives: the next sync must neither duplicate nor loop (Task 8, `lost reply`).
3. A day is cleared and logged again, or an old entry is revived, within one push: no server error (Task 3, `Revive_and_tombstone_same_day`).
4. The app opens offline while signed in: it must not look or act signed out (Task 7, `offline start`).
5. An old export with a very long name or many decimals: it must not block syncing forever (Task 5, `toPushBody`).

## File map

| Path | Responsibility |
|---|---|
| `src/api/Streak.Modules.Identity/RequestHeaderFilter.cs`, `ClaimsPrincipalExtensions.cs` | Shared CSRF check and user id |
| `src/api/Streak.Modules.Sync/SyncContracts.cs`, `SyncConstants.cs`, `PushRequestValidator.cs` | Wire types, strings and limits, validation |
| `src/api/Streak.Modules.Sync/SyncMerge.cs` | Pure server merge |
| `src/api/Streak.Modules.Sync/ISyncStore.cs`, `SyncEndpointRouteBuilderExtensions.cs` | Storage contract, routes |
| `src/api/Streak.Modules.Persistence/{Subject,SubjectGoal,Entry}.cs` and `Configurations/` | Entities and mapping |
| `src/api/Streak.Modules.Persistence/UtcDateTimeConverter.cs`, `EfSyncStore.cs` | UTC timestamps, storage |
| `src/web/src/lib/domain/sync.ts` | Pure client rules |
| `src/web/src/lib/store.svelte.ts` | Dirty tracking, engine hooks, second tab |
| `src/web/src/lib/auth.svelte.ts` | Three-way session status, honest sign-out |
| `src/web/src/lib/sync.svelte.ts` | Engine: timing, requests, account changes |
| `src/web/src/lib/ui/{MergeSheet,SignOutSheet}.svelte` | The two questions |

---

### Task 1: Tables and version counter

**Files:**
- Create: `Subject.cs`, `SubjectGoal.cs`, `Entry.cs`, `UtcDateTimeConverter.cs` and three configurations in `src/api/Streak.Modules.Persistence/`
- Create: `src/api/Streak.Modules.Sync/SubjectType.cs`
- Modify: `ApplicationUser.cs`, `ApplicationUserConfiguration.cs`, `AppDbContext.cs`, `Streak.Modules.Persistence.csproj` (reference Sync)
- Create: migration `HabitSync`
- Test: `src/api/Streak.Api.Tests/SyncSchemaTests.cs`

**Interfaces:**
- Produces: `enum SubjectType { Check = 0, Quantity = 1 }`, with JSON names `check` and `quantity` through `JsonStringEnumConverter<SubjectType>` and `JsonStringEnumMemberName`.
- Produces: `Subject { string UserId, Id, Name; SubjectType Type; string? Unit; int SortOrder; DateTime CreatedAt, UpdatedAt; DateTime? DeletedAt; List<SubjectGoal> Goals }`, `SubjectGoal { string UserId, SubjectId; DateOnly EffectiveFrom; double? Goal }`, `Entry { string UserId, Id, SubjectId; DateOnly Date; double? Value; bool IsFireFilled; DateTime CreatedAt, UpdatedAt; DateTime? DeletedAt }`.
- Produces: `ApplicationUser.SyncVersion` (`long`), `ApplicationUser.TimeZoneId` (`string?`, max 64); `AppDbContext.Subjects`, `SubjectGoals`, `Entries`.

- [ ] **Step 1: Write failing tests** using `StreakApiFactory` and scoped `AppDbContext` instances:
  - `Identity_update_does_not_roll_back_sync_version`: load a user with `UserManager` in scope A; in scope B run `ExecuteUpdateAsync` to raise `SyncVersion` to 1; in scope A set `AccessFailedCount = 1` and call `UserManager.UpdateAsync`. Then `Assert.Equal(1, reloaded.SyncVersion)`.
  - `One_live_entry_per_day`: two live entries with the same user, subject and date throw `DbUpdateException`; one live plus one tombstone saves.
  - `Same_ids_in_two_accounts_coexist`: subject `s1` and entry `e1` save under two users.
  - `Timestamps_read_back_as_utc`: `Assert.Equal(DateTimeKind.Utc, entry.UpdatedAt.Kind)`, and the same for `DeletedAt`.
- [ ] **Step 2: Run** `dotnet test src/api --filter FullyQualifiedName~SyncSchemaTests`. Expected: build errors for the missing types.
- [ ] **Step 3: Add entities and mapping.** Keys (`UserId`, `Id`) and (`UserId`, `SubjectId`, `EffectiveFrom`). `Subject` to `ApplicationUser`, and children to `Subject` through (`UserId`, `SubjectId`), all cascade. Index `IX_Subjects_UserId_SortOrder`. Unique index `UX_Entries_UserId_SubjectId_Date` with `HasFilter("\"DeletedAt\" IS NULL")`. Apply `UtcDateTimeConverter` (write `ToUniversalTime()`, read `SpecifyKind(Utc)`) to every `DateTime`. For the counter:

```csharp
builder.Property(x => x.SyncVersion).HasDefaultValue(0L)
    .Metadata.SetAfterSaveBehavior(PropertySaveBehavior.Ignore);
```

- [ ] **Step 4: Create the migration:** `dotnet ef migrations add HabitSync --project src/api/Streak.Modules.Persistence`. Check that it only adds columns and tables.
- [ ] **Step 5: Run** `dotnet test src/api`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(api): add habit tables and sync version`.

---

### Task 2: Contracts, validation and merge rules

**Files:**
- Create: `SyncContracts.cs`, `SyncConstants.cs`, `PushRequestValidator.cs`, `SyncMerge.cs` in `src/api/Streak.Modules.Sync/`
- Modify: `Streak.Modules.Sync.csproj` (FluentValidation `12.2.0`, reference Identity), `Streak.Api.Tests.csproj` (reference Sync)
- Test: `src/api/Streak.Api.Tests/SyncMergeTests.cs`, `PushRequestValidatorTests.cs`

**Interfaces:**
- Consumes: `SubjectType`.
- Produces:

```csharp
public sealed record SyncGoal(DateOnly From, double? Goal);
public sealed record SyncSubject(string Id, string Name, SubjectType Type, string? Unit, IReadOnlyList<SyncGoal> GoalHistory,
    int SortOrder, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, DateTimeOffset? DeletedAt);
public sealed record SyncEntry(string Id, string SubjectId, DateOnly Date, double? Value, bool IsFireFilled,
    DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, DateTimeOffset? DeletedAt);
public sealed record PushRequest(int SchemaVersion, string AccountId, long BaseVersion, string? TimeZoneId,
    IReadOnlyList<SyncSubject> Subjects, IReadOnlyList<SyncEntry> Entries);
public sealed record PushResponse(long SyncVersion, IReadOnlyList<SyncSubject> Subjects, IReadOnlyList<SyncEntry> Entries);
public sealed record SyncStateResponse(string AccountId, long SyncVersion, IReadOnlyList<SyncSubject> Subjects, IReadOnlyList<SyncEntry> Entries);

public sealed record MergeResult(
    IReadOnlyList<SyncSubject> ChangedSubjects, IReadOnlyList<SyncEntry> ChangedEntries,  // write these
    IReadOnlyList<SyncSubject> ReplySubjects, IReadOnlyList<SyncEntry> ReplyEntries);     // return these
public static class SyncMerge
{
    public static MergeResult Apply(IReadOnlyList<SyncSubject> storedSubjects, IReadOnlyList<SyncEntry> storedEntries,
        IReadOnlyList<SyncSubject> sentSubjects, IReadOnlyList<SyncEntry> sentEntries, DateTimeOffset now);
}
```

`Changed*` holds rows whose final value differs from the stored one. `Reply*` holds sent rows whose final value differs from what was sent, plus changed rows that were not sent. Compare `GoalHistory` by content and in date order; record equality compares lists by reference. Truncate `now` to milliseconds, which is all JavaScript keeps.

- [ ] **Step 1: Write failing merge tests**, one per rule. Use `now = 2026-12-22T10:00Z`:
  - `New_rows_are_inserted_and_not_echoed`: `Changed` has them, `Reply` is empty.
  - `Newer_wins_older_and_equal_lose`: the older one leaves `Changed` empty and puts the stored row in `Reply`.
  - `Deleted_subject_stays_deleted`: stored tombstone at 09:00, sent live at 09:30; `Changed` is empty, `Reply` has the tombstone.
  - `Deleting_a_subject_tombstones_its_entries`: also covers a stored live entry that was not sent.
  - `Entry_for_missing_or_deleted_subject_is_skipped`.
  - `Future_timestamps_are_capped`: sent `updatedAt` 11:00 is stored as 10:00 and returned.
  - `Same_day_keeps_newest_then_larger_id`: times 09:00 and 09:05 keep the later; equal times with ids `a` and `b` keep `b`; the loser has `DeletedAt == now`.
  - `Type_subject_and_date_are_fixed_after_insert`.
  - `Goal_history_is_replaced_as_a_set`: stored goals on days 1 and 2, newer sent goal on day 2 only, result has day 2 only.
- [ ] **Step 2: Write failing validator tests:** a `[Theory]` with one bad value per limit in Global Constraints, `SchemaVersion = 2` giving `Update the app to keep syncing.`, duplicate subject ids, entry ids and goal dates, null lists, and one valid request with a 60-character name.
- [ ] **Step 3: Run** `dotnet test src/api --filter "FullyQualifiedName~SyncMerge|FullyQualifiedName~PushRequestValidator"`. Expected: build errors.
- [ ] **Step 4: Implement** in the order of the spec's "Accepting a push", steps 2 to 6. Use `StringComparer.Ordinal` for ids.
- [ ] **Step 5: Run the same command.** Expected: PASS.
- [ ] **Step 6: Commit** `feat(api): add sync contracts and merge rules`.

---

### Task 3: Storage

**Files:**
- Create: `src/api/Streak.Modules.Sync/ISyncStore.cs`, `src/api/Streak.Modules.Persistence/EfSyncStore.cs`
- Modify: `PersistenceServiceCollectionExtensions.cs` (scoped `ISyncStore`)
- Test: `src/api/Streak.Api.Tests/EfSyncStoreTests.cs`

**Interfaces:**
- Consumes: Tasks 1 and 2.
- Produces:

```csharp
public interface ISyncStore
{
    Task<long?> GetVersionAsync(string userId, CancellationToken ct);                 // null: no such user
    Task<SyncStateResponse?> GetStateAsync(string userId, CancellationToken ct);      // null: no such user
    Task<PushResponse?> PushAsync(string userId, PushRequest request, DateTimeOffset now, CancellationToken ct); // null: stale
}
```

- [ ] **Step 1: Write failing tests:**
  - `Push_then_get_round_trips`: goals, a fire with `null` value, and a tombstone all come back equal, at version 1.
  - `Stale_base_returns_null_and_writes_nothing`.
  - `Concurrent_pushes_accept_exactly_one`: two scopes, same base, `Task.WhenAll`; one null, one not; version is 1.
  - `Revive_and_tombstone_same_day`: store `a` deleted and `z` live for one day, push `a` live and `z` deleted, both newer. Only `a` is live. Repeat with the ids swapped.
  - `Purges_only_this_users_old_tombstones`: 91 days goes, 89 stays, another user's 91 stays.
  - `Time_zone_is_saved_and_unknown_is_ignored`: `Asia/Ho_Chi_Minh` is saved; `Nowhere/None` leaves it unchanged.
- [ ] **Step 2: Run** `dotnet test src/api --filter FullyQualifiedName~EfSyncStoreTests`. Expected: build errors.
- [ ] **Step 3: Implement.** `GetStateAsync` reads the version before the rows. `PushAsync` uses one `BeginTransactionAsync`: `ExecuteUpdateAsync` on `Id` and `SyncVersion` (0 rows: return null), load all the user's subjects with goals, load entries only for subjects named in the push, call `SyncMerge.Apply`, then `SaveChangesAsync` twice (tombstoned rows, then the rest), then purge and time zone, then commit. Skip the purge of a subject that this push touched.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): store synced habits`.

---

### Task 4: `GET /sync` and `POST /sync`

**Files:**
- Create: `RequestHeaderFilter.cs`, `ClaimsPrincipalExtensions.cs` in `src/api/Streak.Modules.Identity/`; `SyncEndpointRouteBuilderExtensions.cs` in `src/api/Streak.Modules.Sync/`
- Modify: `IdentityEndpointRouteBuilderExtensions.cs` (use the shared helpers), `IdentityServiceCollectionExtensions.cs` (`SetPreflightMaxAge(TimeSpan.FromHours(1))`), `Program.cs` (`app.MapSyncModule();`)
- Test: `src/api/Streak.Api.Tests/SyncEndpointTests.cs`, `CorsTests.cs`

**Interfaces:**
- Consumes: `ISyncStore`, `PushRequestValidator`.
- Produces: `string? ClaimsPrincipal.GetUserId()` (`sub`, then `NameIdentifier`); `RouteHandlerBuilder.RequireStreakHeader()`; `IEndpointRouteBuilder.MapSyncModule()`.

- [ ] **Step 1: Write failing tests** with a cookie client, unless noted:
  - `Get_without_session_returns_401`, and the same for `POST`.
  - `New_account_is_empty`: version 0, empty lists, non-empty `accountId`, `Cache-Control: no-store`.
  - `Push_then_get`: `200` with version 1, then `GET` returns the rows, with JSON `"type":"check"` and `"date":"2026-12-22"`.
  - `Get_since_current_version_returns_204`; with a different `accountId` in the query it returns `200` and the full state.
  - `Push_without_header_returns_400`, `Push_with_stale_base_returns_409`, `Push_for_other_account_returns_403`, `Push_with_schema_2_returns_400`, `Push_with_invalid_row_returns_400`, each checking the spec's string.
  - `Bearer_token_works` for both routes.
  - `Users_cannot_see_each_other`: user B pushes user A's ids; A's rows are unchanged.
  - In `CorsTests`: the `/sync` preflight has `Access-Control-Max-Age: 3600`.
- [ ] **Step 2: Run** `dotnet test src/api --filter "FullyQualifiedName~SyncEndpoint|FullyQualifiedName~Cors"`. Expected: FAIL with `404`.
- [ ] **Step 3: Implement.** Check order for `POST`: session, header, schema version and rows, account, version. A valid token for a deleted user returns `401`.
- [ ] **Step 4: Run** `dotnet test src/api`. Expected: PASS, with the existing auth tests unchanged.
- [ ] **Step 5: Commit** `feat(api): add GET and POST /sync`, then open the API pull request.

---

### Task 5: Client rules

**Files:**
- Create: `src/web/src/lib/domain/sync.ts`
- Modify: `types.ts`, `transfer.ts`, `actions.ts` (`moveSubject`) in `src/web/src/lib/domain/`
- Test: `sync.test.ts`, `transfer.test.ts`, `actions.test.ts` in the same folder

**Interfaces:**
- Produces: `SyncMeta` as in the spec, `StreakDoc.sync?: SyncMeta`, and:

```ts
export interface Rows { subjects: Subject[]; entries: Entry[] }
export interface ServerState extends Rows { accountId: string; syncVersion: number }
export interface PushResult extends Rows { syncVersion: number }
export interface PushBody extends Rows { schemaVersion: 1; accountId: string; baseVersion: number; timeZoneId: string | null }

export function trackChanges(before: StreakDoc, after: StreakDoc): StreakDoc
export function pendingRows(doc: StreakDoc): Rows
export function toPushBody(doc: StreakDoc, sent: Rows, timeZoneId: string | null): PushBody
export function reconcile(doc: StreakDoc, state: ServerState, now: Date): StreakDoc
export function acknowledge(doc: StreakDoc, sent: Rows, result: PushResult): StreakDoc
export function emptyBound(flagsFrom: StreakDoc, accountId: string, email: string, now: Date): StreakDoc
export function toGuest(doc: StreakDoc): StreakDoc                       // drops `sync`, keeps rows
export function guestChoice(account: StreakDoc, guest: StreakDoc): 'none' | 'merge' | 'ask'
export function mergeGuest(account: StreakDoc, guest: StreakDoc, now: Date): StreakDoc
```

`acknowledge` compares each current row's `updatedAt` with the row in `sent`. `pendingRows` ignores dirty ids whose row no longer exists. `reconcile` and `acknowledge` convert server timestamps with `new Date(x).toISOString()` and drop entries whose subject is missing or deleted, along with their dirty ids.

- [ ] **Step 1: Write failing tests in `sync.test.ts`:**
  - `trackChanges`: a guest document is returned unchanged; `toggleToday`, `deleteSubject` and an import each mark exactly the changed ids; flag-only changes mark nothing.
  - `slow clock`: the row's `updatedAt` is 10:00:00.000 and it is edited at 09:55; the result is 10:00:00.001.
  - `reconcile`, one test each: a clean row takes the server's copy even if the local one is newer; a clean row missing on the server is dropped; a dirty newer row stays dirty; a dirty older or equal row becomes the server's and clean; a deleted server subject beats a newer dirty edit; a dirty row missing on the server stays; two live entries for one day keep the newest, then the larger id, and the loser is a dirty tombstone.
  - `restored server`: `syncVersion` 3 with local `baseVersion` 9 keeps every local row and marks it dirty.
  - `reconcile` sets `onboardingSeen` when the account has a live subject.
  - `acknowledge`: clears matching rows; keeps a row dirty if it changed after sending; applies returned rows only to clean ones; sets `baseVersion`.
  - `guestChoice`: all four outcomes, including `merge` when every guest subject id is in the account.
  - `mergeGuest`: added rows are dirty; tombstoned guest rows are skipped; a deleted account subject stays deleted.
  - `toPushBody`: a 70-character name becomes 60, a unit is cut to 12, value `2.555` becomes `2.56`, `sortOrder` 1.5 becomes an integer, duplicate goal dates keep the one `goalOn` uses, and goals are sorted by date.
- [ ] **Step 2: Extend the other tests:** `exportDoc` omits `sync`; `parseImport` drops `sync` and rejects a 65-character id; `mergeDocs` keeps the local `sync`; `shouldShowNudge` is false for a bound document; `moveSubject` with two live subjects both at `sortOrder` 1 moves the chosen one and gives every live subject a distinct position.
- [ ] **Step 3: Run** `cd src/web && npx vitest run src/lib/domain`. Expected: FAIL.
- [ ] **Step 4: Implement.** Export `round2` from `actions.ts` for reuse. In `moveSubject`, renumber live subjects 0 to n only when there is a tie, so ordinary moves still change two rows.
- [ ] **Step 5: Run the same command, then** `npm run check`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(web): add sync merge rules`.

---

### Task 6: Store support

**Files:**
- Modify: `src/web/src/lib/store.svelte.ts`, `src/web/src/lib/domain/persistence.ts`
- Test: `src/web/src/lib/store.test.ts`, `src/web/src/lib/domain/persistence.test.ts`

**Interfaces:**
- Consumes: `trackChanges`.
- Produces on the store: `replace(update: (doc: StreakDoc, now: Date) => StreakDoc, opts?: { forgetUndo?: boolean }): boolean` (saves without marking dirty; on a failed save, leaves the document unchanged and returns false); `onLocalChange(cb: () => void): () => void` (called after `dispatch` only).
- Produces in `persistence.ts`: `parkDoc(storage, doc): boolean`, `loadParked(storage, accountId): StreakDoc | null`, `dropParked(storage, accountId): void`, with key `streak.doc.parked.<accountId>`. `loadParked` returns null for unreadable text and leaves it in place.

- [ ] **Step 1: Write failing tests:** `dispatch` on a bound document saves the row and its dirty id in one `setItem`; `replace` marks nothing dirty, does not call `onLocalChange`, and keeps undo working unless `forgetUndo`; `replace` with a failing `setItem` returns false and keeps the old document; a `storage` event for `STORAGE_KEY` loads the other tab's document, and one for another key does nothing; the listener is gone after `dispose`; parking round-trips, and corrupt parked text returns null and stays.
- [ ] **Step 2: Run** `cd src/web && npx vitest run src/lib/store.test.ts src/lib/domain/persistence.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Ignore `storage` events while `loadError` is set, and ignore a new value that does not load cleanly.
- [ ] **Step 4: Run the same command.** Expected: PASS, with existing tests unchanged.
- [ ] **Step 5: Commit** `feat(web): track unsynced changes in the store`.

---

### Task 7: Honest session status

**Files:**
- Modify: `src/web/src/lib/auth.svelte.ts`, `src/web/src/lib/api.ts`
- Test: create `src/web/src/lib/auth.test.ts`

**Interfaces:**
- Produces: `auth.status: 'unknown' | 'signed-in' | 'signed-out'`; `auth.onChange(cb: () => void): () => void`, called after every `refresh`, `login`, `register` and `logout`; `auth.expire(): void` (sets `signed-out`); `auth.logout(): Promise<boolean>` (true on success or `401`).
- Produces in `api.ts`: `SYNC_PATH = '/sync'`. `authRequest` is reused, since it already adds the header to `POST`.

- [ ] **Step 1: Write failing tests:** `offline start` (`fetch` rejects) gives `unknown`; `500` gives `unknown`; `401` gives `signed-out`; `200` gives `signed-in` with the email; after a success, a failed refresh keeps the email; `logout` with `204` or `401` returns true and signs out; `logout` with a network error or `500` returns false and stays signed in.
- [ ] **Step 2: Run** `cd src/web && npx vitest run src/lib/auth.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement**, then run the same command plus `npx vitest run src/routes/Login.test.ts src/lib/ui/settings.test.ts`. Expected: PASS.
- [ ] **Step 4: Commit** `fix(web): tell offline apart from signed out`.

---

### Task 8: Sync engine

**Files:**
- Create: `src/web/src/lib/sync.svelte.ts`
- Test: `src/web/src/lib/sync.test.ts`

**Interfaces:**
- Consumes: Tasks 5 to 7.
- Produces:

```ts
export type SyncStatus = 'off' | 'idle' | 'syncing' | 'offline' | 'sign-in' | 'error'
export interface MergeQuestion { deviceHabits: number; accountHabits: number }
export function createSync(deps: { store: ReturnType<typeof createStore>; auth: typeof auth; storage: Storage }): {
  readonly status: SyncStatus
  readonly error: string | null
  readonly pendingCount: number
  readonly question: MergeQuestion | null
  start(): void
  answer(choice: 'merge' | 'account' | 'cancel'): Promise<void>
  signOut(): Promise<{ ok: true } | { ok: false; error: string }>
  removeFromDevice(): boolean
  dispose(): void
}
```

`pendingCount` counts dirty rows that still exist. `offline` covers network errors, `404` and `5xx`.

- [ ] **Step 1: Write failing timing tests** with fake timers and a small in-memory fake server behind `fetch`:
  - Three changes within 2.5 s send one `POST` with only the changed rows; a guest document sends nothing.
  - `visibilitychange` to hidden, and `pagehide`, each push at once with `keepalive: true`; a body over 60,000 bytes has no `keepalive`; nothing dirty means no request.
  - Becoming visible, and the `online` event, each pull.
  - An edit during a push goes out in a second push, never at the same time.
  - `409` pulls and pushes again; a server that always answers `409` gets 3 pushes, then a retry after 5 s.
  - `lost reply`: the server saves the push but `fetch` rejects; the next run ends with nothing dirty, one row on the server, and no second write.
  - Network errors retry at 5 s, 30 s, 2 min, 5 min and 5 min; `404` behaves the same.
  - `400` shows the server's message and does not retry until the next change; `401` gives `sign-in` and keeps every habit.
  - With `store.loadError` set, no request is sent.
- [ ] **Step 2: Write failing account tests**, one per row of the spec's account table, plus:
  - The question leaves the document a guest one until answered, and includes habits added while it was open.
  - `account` replaces the guest habits; `cancel` signs out and keeps them.
  - Account A with unsent changes, then B signs in: B never receives A's rows. A signs in again: A's changes are uploaded and the parked copy is removed only after a successful save.
  - A failed park cancels the switch, signs B out and keeps A's document.
  - Same email with a new `accountId`: the habits are uploaded, not replaced.
  - `403` on a push leads to a pull and the different-account path.
- [ ] **Step 3: Write failing sign-out tests:** success pushes first, then logs out, then leaves an empty guest document with `onboardingSeen` kept; a failed push or logout returns the spec's message and changes nothing; `removeFromDevice` parks unsent changes first and returns false if that fails.
- [ ] **Step 4: Run** `cd src/web && npx vitest run src/lib/sync.test.ts`. Expected: FAIL.
- [ ] **Step 5: Implement.** One `run()` loop owns all requests, with a `runAgain` flag for triggers that arrive meanwhile. Binding order after a pull: load the parked document for this account, or use `emptyBound`; `reconcile` it; then apply `guestChoice` to the guest document. Before saving any response, check that the document is still bound to the account the request was made for, and otherwise discard the response.
- [ ] **Step 6: Run the same command.** Expected: PASS.
- [ ] **Step 7: Commit** `feat(web): add the sync engine`.

---

### Task 9: Screens

**Files:**
- Create: `MergeSheet.svelte`, `SignOutSheet.svelte` in `src/web/src/lib/ui/`
- Modify: `main.ts` (create and start sync, pass it to `App`), `App.svelte`, `routes/Settings.svelte`
- Test: `src/web/src/lib/ui/sync.test.ts`, `src/web/src/lib/ui/settings.test.ts`

**Interfaces:**
- Consumes: `createSync`, `downloadExport`, `Sheet`.
- Produces: `MergeSheet { question; onAnswer(choice); onExport() }`, `SignOutSheet { onConfirm(): Promise<string | null>; onClose() }` (a string is the error to show).

- [ ] **Step 1: Write failing tests:**
  - `MergeSheet` shows the spec's title, both counts ("1 habit" when singular) and four buttons; Escape and Close call `onAnswer('cancel')`; Export keeps the sheet open.
  - `SignOutSheet` disables its button while working and shows a returned error in `role="alert"`.
  - Settings shows each status line from the spec, including "Waiting to upload 1 change". The `sign-in` status shows "Sign in again" and "Remove from this device". Signed out as a guest, it still shows "Sign in".
  - The copy "Everything lives on this device" appears only for guests, and "(coming soon)" is gone.
  - Update the existing sign-out test for the confirm step.
- [ ] **Step 2: Run** `cd src/web && npx vitest run src/lib/ui`. Expected: FAIL.
- [ ] **Step 3: Implement.** `App.svelte` shows `MergeSheet` over any route while `sync.question` is set. Settings takes `sync` as a prop and shows `store.doc.sync?.email ?? auth.email`.
- [ ] **Step 4: Run** `npm test`, `npm run check` and `npm run build` in `src/web`. Expected: PASS.
- [ ] **Step 5: Try it in a browser** against `dotnet run`, with two separate profiles: guest habits then sign-in on both, the question, logging on each, offline then online, sign-out. Fix what this finds and add a test for each fix.
- [ ] **Step 6: Commit** `feat(web): show sync status and account questions`.

---

### Task 10: Documents

**Files:**
- Modify: `docs/ADR.md`, `docs/SCHEMA.md`, `docs/PRD.md`, `CLAUDE.md`, `README.md`, `docs/cli/README.md`, and the status line of the spec

- [ ] **Step 1: Amend the ADRs.** ADR-0002: `POST` carries changed rows only. ADR-0012: deleted habits stay deleted, purge inside `POST`, imports keep their timestamps, clean rows missing on the server are dropped.
- [ ] **Step 2: Update SCHEMA** §2.3, §2.4 and §4: composite keys, text ids, 60-character names, `SubjectGoals`, no `Goal` copy, `PropertySaveBehavior.Ignore` on `SyncVersion`.
- [ ] **Step 3: Update `CLAUDE.md`, README and PRD §7.6 to §7.7:** sync exists, guests stay local, sign-out removes local habits, where the merge rules live on each side.
- [ ] **Step 4: Run** `grep -rn "not implemented\|Not built yet\|browser-only\|coming soon" CLAUDE.md README.md docs/PRD.md src/web/src`. Expected: nothing about sync.
- [ ] **Step 5: Commit** `docs: record habit sync`, then open the web pull request.

---

## After deploy

- [ ] Deferred by Dat on 2026-12-23, no longer blocks the web release: a backup copy exists off the VPS and has been restored once (spec, decision 10).
- [ ] `curl -s -o /dev/null -w '%{http_code}' https://api.habit.datmai.net/sync` prints `401`, before the web pull request merges.
- [ ] The spec's "By hand after deploy" checks pass on two real devices.

## Spec coverage

| Spec section | Task |
|---|---|
| Data, findings from the throwaway build | 1, 3 |
| Validation, accepting a push | 2, 3 |
| HTTP surface, preflight cache | 4 |
| Dirty rows, merge rules, normalising, "Move up" tie | 5 |
| Storage problems, two tabs, set aside | 6, 8 |
| Offline and session status | 7, 8 |
| When it syncs, `409`, flush, retries | 8 |
| Accounts and local habits, sign-out | 8, 9 |
| What the person sees | 9 |
| ADR and SCHEMA changes | 10 |
| Release and backup | Global Constraints, After deploy |

## Execution handoff

Recommended: subagent-driven for this plan. A mistake in the merge or account rules loses someone's history, so a fresh review after each task is worth its cost.
