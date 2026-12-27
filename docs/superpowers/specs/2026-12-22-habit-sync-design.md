# Design: Habit sync across devices

**Status:** Approved (2026-12-22)  
**Scope:** Second product API slice, after password auth (#16). `GET /sync` and `POST /sync`, the tables behind them, and the PWA sync engine, including what happens to local habits on sign-in and sign-out. No reminders, Google, passkey, email or native client.
**Related:** ADR-0002, ADR-0012, ADR-0013; `docs/SCHEMA.md` §2.3, §2.4, §4; `docs/PRD.md` §7.7; auth spec `docs/superpowers/specs/2026-12-20-backend-password-auth-design.md`
**Plan:** `docs/superpowers/plans/2026-12-22-habit-sync.md`

## Goal

A signed-in person sees the same habits on every device. Logging stays instant and works offline. Nothing already on a device is lost or mixed into the wrong account without the person choosing it. Guest mode keeps working exactly as today.

**Not goals:** instant updates while two devices are both open (an open app checks once a minute), server-side streaks, per-user quotas, syncing themes or layout.

## Decisions

Dat approved the recommended answer to each of these on 2026-12-22.

| # | Question | Recommendation | Main alternative and its cost |
|---|---|---|---|
| 1 | You sign in on a device that has habits, and the account has habits too. | **Ask:** "Add them to my account" or "Use my account only". Skip the question when either side is empty. | Always merge. No question, but the same habit started on two devices appears twice, and someone else's guest habits can land in your account. |
| 2 | What stays on the device after sign-out? | **Remove the account's habits**, after uploading everything. Sign-out needs a connection. | Keep a copy. Feels safer, but the next person sees your habits, and the copy goes stale or gets merged back in later. |
| 3 | Another account signs in while the first still has changes that were never uploaded. | **Set them aside on the device** and upload them when the first account signs in again. Never mix accounts. | Block the second sign-in, or discard the changes. |
| 4 | Send the whole history on each `POST`, or only changed rows? | **Only changed rows.** `GET` still returns everything. | Whole history, as ADR-0002 says. Simpler to describe, but it outgrows the 64 KiB browser limit for requests sent while the app closes (see Flush). |
| 5 | A habit is deleted on one device and edited on another. | **Delete wins**, whatever the timestamps say. | Last write wins. An offline rename or reorder brings the habit back, without its history. |
| 6 | Does goal history sync row by row? | **No, it travels with its habit.** Stored in `SubjectGoals`, replaced as a set. | Separate rows with `UpdatedAt` and `DeletedAt`, as SCHEMA says. Needs ids and a migration of the stored document, to save one rare conflict. |
| 7 | What identifies a row on the server? | **(`UserId`, `Id`)**, with `Id` as text. | `Id` alone, as SCHEMA says. The same habit id can legitimately reach two accounts (export from one, import to the other), which would then collide. |
| 8 | Where do 90-day-old deletions get purged? | **Inside each accepted `POST`**, for that user. | A scheduled job, as ADR-0012 says. More to run, no visible difference. |
| 9 | Do imported rows get a fresh `UpdatedAt`? | **No, keep today's behaviour**, so the result matches the preview. | Fresh timestamps, as ADR-0012 says. An old backup would then overwrite newer days. |
| 10 | Is a server backup needed first? | **Yes, before release:** a nightly copy of the SQLite file off the VPS, as its own small task. With decision 2, the server can hold the only copy. | Ship without. A lost volume then loses the habits of anyone signed out everywhere. |

Decisions 4 to 9 differ from the ADRs or SCHEMA. The last task of the plan updates those documents.

## Approaches considered

1. **Changed rows up, full state down (chosen).** Each device keeps a list of rows it has not uploaded. Small uploads, one version number, and the merge rules already in `transfer.ts` mostly carry over.
2. **Full state both ways.** Closest to ADR-0002 and needs no list of changed rows. Rejected for upload size. It also cannot tell "I changed this" from "I have an old copy", which decisions 2, 3 and 5 rely on.
3. **An operation log or CRDT.** Handles every conflict precisely. Rejected as far more machinery than one person with a few devices needs.

## How it works

Every document on a device is either a **guest** document or **bound** to one account. A bound document carries a `sync` field, saved in the same `localStorage` write as the habits, so the two cannot disagree after a crash:

```ts
interface SyncMeta { accountId: string; email: string; baseVersion: number; dirtySubjects: string[]; dirtyEntries: string[] }
// StreakDoc gains: sync?: SyncMeta      (absent = guest)
```

A row is **dirty** when this device changed it and the server has not confirmed it. All other rows are **clean**, meaning they are copies of what the server had. That gives one simple merge rule:

- **Clean rows:** the server's version always wins. If the server no longer has the row, drop it.
- **Dirty rows:** the newer `updatedAt` wins, and a tie goes to the server.

`schemaVersion` stays 1 because the field is optional. Export leaves `sync` out, and import ignores it.

### Marking rows dirty

`store.dispatch` compares rows before and after each action. Actions never mutate rows, so an object comparison finds every change, including imports, with no edits to the actions. For each changed row on a bound document it:

1. Adds the id to the dirty list.
2. Makes sure `updatedAt` moved forward: if the new value is not later than the old one, it becomes the old one plus 1 ms. Otherwise an edit from a device with a slow clock would lose to the row it edited.

## HTTP surface

Both routes accept the auth cookie or a Bearer token and return `401 {"error":"Unauthorized."}` otherwise. Responses carry `Cache-Control: no-store`.

### `GET /sync?accountId=<id>&since=<version>`

Both parameters are optional. If `accountId` is the caller's and `since` equals the current version, the answer is `204`. Otherwise:

```json
{ "accountId": "…", "syncVersion": 42,
  "subjects": [{ "id": "…", "name": "Read", "type": "check", "unit": null, "sortOrder": 0,
                 "goalHistory": [{ "from": "2026-12-01", "goal": 5 }],
                 "createdAt": "…", "updatedAt": "…", "deletedAt": null }],
  "entries": [{ "id": "…", "subjectId": "…", "date": "2026-12-22", "value": 1, "isFireFilled": false,
                "createdAt": "…", "updatedAt": "…", "deletedAt": null }] }
```

Tombstones are included until purged. The server reads the version before the rows. If a write lands in between, the client gets a version that is too old, and its next `POST` is safely rejected.

### `POST /sync`

Requires `X-Streak-Request: 1`. Body: `{ schemaVersion: 1, accountId, baseVersion, timeZoneId, subjects, entries }`, where the rows are the dirty ones in the shape above.

| Case | Status | Body |
|---|---|---|
| Accepted | `200` | `{ syncVersion, subjects, entries }`: only rows whose stored version differs from what was sent, plus other rows the server had to change |
| `baseVersion` is not current | `409` | `{ "error": "Your data changed on another device." }`, nothing written |
| `accountId` is not the caller | `403` | `{ "error": "This device is linked to a different account." }` |
| Header missing | `400` | `{ "error": "Missing request header." }` |
| Unknown `schemaVersion` | `400` | `{ "error": "Update the app to keep syncing." }` |
| Invalid rows | `400` | `{ "error": "<first problem>" }` |

`accountId` closes a real gap: two tabs share one cookie, so after an account switch in one tab, the other could upload the first account's habits to the second.

**Validation.** Ids 1 to 64 characters, name up to 60, unit up to 12, type `check` or `quantity`, dates from 2000-01-01, values 0 to 1,000,000, goals above 0 or null, no duplicate ids or goal dates. The name limit is 60 because that is what the app allows today; SCHEMA's 40 would reject real habits. An unknown `timeZoneId` is ignored, not an error.

A rejected row would block syncing forever, so the client normalises rows as it sends them: trims long names and units, rounds numbers to 2 decimals, and keeps one goal per date. Import also starts rejecting ids over 64 characters.

## Server

### Data

One additive migration, `HabitSync`:

- **`AspNetUsers`** gains `SyncVersion` (integer, default 0) and `TimeZoneId` (text 64, nullable).
- **`Subjects`**: key (`UserId`, `Id`), `Name`, `Type`, `Unit`, `SortOrder`, `CreatedAt`, `UpdatedAt`, `DeletedAt`. The `Goal` copy in SCHEMA is dropped, because nothing reads it.
- **`SubjectGoals`**: key (`UserId`, `SubjectId`, `EffectiveFrom`), `Goal` nullable (null means the goal was removed from that day). Cascades from `Subjects`.
- **`Entries`**: key (`UserId`, `Id`), `SubjectId`, `Date`, `Value`, `IsFireFilled`, `CreatedAt`, `UpdatedAt`, `DeletedAt`. Cascades from `Subjects`. Unique index on (`UserId`, `SubjectId`, `Date`) where `DeletedAt IS NULL`.

Reminder columns wait for the reminders slice.

Text ids keep the "larger id wins" tie-break identical in JavaScript and C# (ordinal comparison). `Guid` compares differently.

### Things checked in a throwaway build

These were tested against this repository's packages (EF Core 10.0.16, SQLite), and each changes the code:

| Finding | Consequence |
|---|---|
| Identity's user update writes every column. A sign-in that overlaps a sync puts the old counter value back. | Configure `SyncVersion` with `PropertySaveBehavior.Ignore`. `ExecuteUpdate` can still change it. |
| Reviving one entry and tombstoning another for the same day in one `SaveChanges` can break the unique index. | Save in two steps in the same transaction: tombstones first, then live rows. |
| `DateTime` values come back without a UTC marker, so JavaScript would read them as local time. | A shared UTC value converter on every sync timestamp. |
| EF opens SQLite transactions with the write lock already held. | A plain `BeginTransactionAsync` is enough; no lock-upgrade failures. |

Sync timestamps are `DateTime` in UTC, not `DateTimeOffset`, because EF [cannot compare `DateTimeOffset` in SQLite queries](https://learn.microsoft.com/ef/core/providers/sqlite/limitations) and the purge needs that.

### Accepting a push

In one transaction:

1. `UPDATE AspNetUsers SET SyncVersion = SyncVersion + 1 WHERE Id = @user AND SyncVersion = @base`. No row changed means `409` and rollback.
2. Cap `updatedAt` and `deletedAt` at the server's current time, so a device with a fast clock cannot win forever.
3. **Subjects:** insert if new. If the stored one is deleted, keep it deleted. Otherwise replace it, goals included, when the incoming one is newer. `Type` and `CreatedAt` never change after insert.
4. **Deleted subjects:** tombstone all their live entries.
5. **Entries:** skip if the subject does not exist or is deleted. Insert if new, replace if newer. `SubjectId` and `Date` never change after insert.
6. **One live entry per day:** keep the newest `updatedAt`, then the larger id, and tombstone the rest.
7. Purge this user's tombstones older than 90 days, update `TimeZoneId`, save, commit.

### Modules

`Streak.Modules.Sync` holds the contracts, validator, merge rules (pure functions) and endpoints, and defines `ISyncStore`. Persistence holds the entities and implements it, the same split as `IRefreshTokenStore`. Sync references Identity for the CSRF check and the user id, which move from private helpers to shared ones.

## Client

### When it syncs

| Trigger | Action |
|---|---|
| App open, app visible again, window brought to the front (`focus`), back online, sign-in | Pull, then push if anything is dirty |
| Every minute while the app is on screen and signed in | The same, unless a retry is already waiting |
| Local change | Push 2.5 s after the last change |
| App hidden or closed (`visibilitychange`, `pagehide`) | Push now |

A desktop window next to others stays visible, so `visibilitychange` alone never fires for it. That is why `focus` and the one-minute check exist. An unchanged account answers `204`.

One request runs at a time. A change made during a push stays dirty, because its `updatedAt` no longer matches what was sent, and goes in the next one.

**On `409`:** pull, merge, push again with the new version, up to 3 times, then wait for the retry timer. If the merge leaves nothing dirty, there is no second push. That also covers a push that was saved but whose reply was lost.

**On network failure, `404` or `5xx`:** retry after 5 s, 30 s, 2 min, then every 5 min. Any trigger above retries at once. **On `400`:** stop and show the message until the next local change or app open. **On `401`:** stop and ask the person to sign in again. **On `403`:** pull, which returns the real account, then follow "Different account" below.

### Flush

A normal request can be cancelled when the page closes. `fetch` with `keepalive: true` survives, but the [Fetch standard](https://fetch.spec.whatwg.org/#http-network-or-cache-fetch) caps those bodies at 64 KiB in total. An entry is roughly 240 bytes of JSON, so a full history passes the cap at around 270 entries, about three months of three habits. Changed rows almost always fit. Pushes up to 60,000 bytes use `keepalive`; larger ones, such as a first upload, do not. A flush that fails loses nothing, because the rows are still dirty at the next open.

The custom header makes each push need a CORS preflight. The API sets a 1-hour preflight cache so that a closing page rarely waits for one.

### Offline

Everything works as today and changes collect in the dirty list. Today `auth.refresh()` treats "no network" as "signed out". It must now tell three results apart: signed in, signed out (`401`), and unknown (network failure or `5xx`). Unknown keeps the account shown from `sync.email`.

### Storage problems

Sync is off whenever `store.loadError` is set. In that state the in-memory document is blank while the real data is still on disk, and syncing would treat the blank one as true.

### Two tabs

Each tab holds its own copy and overwrites the other's save today. The store will listen for the browser's `storage` event and load the other tab's document. Every change is saved immediately, so this loses nothing.

## Accounts and local habits

After any successful sign-in or session check, the client pulls and compares the account with the device.

| Device has | Account has | Result |
|---|---|---|
| Guest, no habits | anything | Show the account's habits |
| Guest habits | no habits | Upload them, no question |
| Guest habits | habits, and every guest habit is among them | Merge, no question |
| Guest habits | other habits | **Ask** (below) |
| Same account | anything | Normal pull and push |
| Different account, all uploaded | anything | Replace with the new account's habits |
| Different account, changes not uploaded | anything | Set the old document aside, then as above |

**The question**

> **Add this device's habits?**
> This device has 3 habits. Your account has 4.
> [Add them to my account] [Use my account only] [Export a copy] [Cancel and sign out]
>
> "Use my account only" removes this device's 3 habits. Export a copy first if you want to keep them.

The document stays a guest document until the person answers. Closing the app asks again at the next open. Habits are never matched by name.

**Set aside** means saving to `streak.doc.parked.<accountId>`. It is loaded and uploaded when that account next signs in here. If the save fails, the switch is cancelled, the new account is signed out, and the old habits stay.

**Same email, different account id** means the account was recreated, for example after a server loss. The device's habits are treated as guest habits, so they are uploaded, not replaced. Likewise, if the server's version is lower than the device's, the server was restored from a backup: every local row becomes dirty and is offered again.

**Sign-out**

1. Confirm: "Sign out? Your habits stay in your account and are removed from this device."
2. Push anything dirty. If that fails, stay signed in and say "Could not upload your latest changes. Connect to the internet and try again."
3. Call `/auth/logout`. If it cannot be reached, stay signed in. JavaScript cannot clear an `HttpOnly` cookie, so today's offline sign-out silently undoes itself at the next open.
4. Reset to an empty guest document. Themes and seen-once flags stay.

**Session expired.** Habits stay and logging keeps working. Settings shows "Sign in again to keep syncing" and also offers "Remove from this device", which sets unsent changes aside first.

## What the person sees

Settings shows the email and one status line: "Up to date", "Syncing", "Waiting to upload 3 changes", "Offline. Changes are saved on this device.", "Sign in again to keep syncing", or the server's error. Home shows nothing new, since a failed sync never blocks logging. The export nudge ("Your habits live only on this device") appears only for guests. Welcome is skipped when the account already has habits.

## Found while building

- The server accepts a delete only if it is newer than its own row. To keep "delete wins", the client moves its unsent delete just past a later edit when it merges.
- Signing out before the first successful pull keeps guest habits on the device, because the account does not have them.

## Accepted edge cases

- Two offline devices log the same day: the newest entry wins, even if it is a fire.
- Two offline devices each spend the last fire on different days: the later day is not covered, and the streak breaks there on both devices.
- Two devices edit the same habit: the newer edit wins as a whole, so a rename can undo a goal change.
- A device offline for over 90 days can bring back a habit it edited itself. Unedited rows are cleaned up, which is better than ADR-0012 expected.
- Both devices add a habit offline: the two can share a position. Today "Move up" does nothing on such a tie, so this slice makes it renumber.

## Testing

**API:** round trip; `204` when unchanged; stale version gives `409` and writes nothing; two simultaneous pushes with one version give one `200` and one `409`; `401`, `403`, missing header, each validation rule; delete beats a newer edit; same-day conflict, including clear and revive; same ids in two accounts stay separate; clock capping; purge; a sign-in that overlaps a push does not roll the version back; timestamps come back as UTC.

**Web, pure:** dirty tracking, slow clock, every merge rule, lost reply, edit during a push, restored server, goal history, normalising.

**Web, engine (fake timers and `fetch`):** debounce, flush and its size limit, `409` retry limit, backoff, offline start, each account row in the table above, set aside and restore, sign-out success and failure, sync off on load errors, second tab.

**By hand after deploy:** two real devices; log on a phone, lock it at once, open the laptop; aeroplane mode on both, then reconnect; close and reopen on iOS.

## Release

1. Backup (decision 10): deferred by Dat on 2026-12-23. Until it exists, losing the server loses the habits of anyone signed out everywhere.
2. **API pull request first.** The migration only adds, so the current UI is unaffected.
3. **Web pull request second**, once `/sync` answers `401` in production. If the web ever arrives first, `404` counts as a retry, not an error.

To undo, revert the web pull request. Older UI ignores the `sync` field, but edits made with it are not marked dirty, so returning to the new version would replace them with the server's copy. Prefer fixing forward.

## Success criteria

- A habit logged on one device appears on another when that one is opened or brought to the front.
- Every row of the account table behaves as written, with no silent loss.
- Logging never waits on the network, and guest mode is unchanged.
- `dotnet test`, `npm test` and `npm run check` pass.
