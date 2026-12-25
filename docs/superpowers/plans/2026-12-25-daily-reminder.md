# Daily reminder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** Spec approved 2026-12-25. In progress.

**Goal:** Send one notification a day, at the account's chosen time, to each device that turned it on, only when habits are unfinished.

**Architecture:** A background service in the Reminders module checks every 30 seconds which accounts are due, claims the day in SQLite, then sends Web Push. Rules are pure functions; storage and sending sit behind interfaces. The web app subscribes the browser, and a small script imported into the generated service worker shows the message.

**Tech Stack:** .NET 10, EF Core SQLite `10.0.16`, `Lib.Net.Http.WebPush` `3.3.1` (new), xUnit; Svelte 5, TypeScript, Vitest, `vite-plugin-pwa` (`generateSW` with `importScripts`).

**Spec:** `docs/superpowers/specs/2026-12-25-daily-reminder-design.md`

## Global Constraints

- Two pull requests: Tasks 1 to 5 (API, with the spec and this plan), then Tasks 6 to 9 (web and docs). The web one merges after `/reminders` answers `401` in production.
- Persistence owns entities and migrations and implements `IReminderStore`. Reminders must not reference Persistence. Fluent API only, one configuration file per entity.
- Only `GET` and `POST`. `POST` needs `X-Streak-Request: 1`. Responses send `Cache-Control: no-store`. Errors are `{ "error": "<message>" }`, as constants.
- Default time 20:00. Check every 30 s. Send at most 2 hours late and never after local midnight. 10 devices per account. Endpoint up to 2048 characters. Requests time out after 10 s. Retries after 5 s and 30 s.
- Missing or malformed push keys never stop the API.
- Logs never contain endpoints, keys or habit names.
- `schemaVersion` stays 1 and `/sync` does not change, so pasted widgets keep working.

## Review Focus

1. The server restarts just after sending: nobody gets a second reminder (Task 3, `A_second_run_sends_nothing`).
2. The person moves the time to later the same evening after being reminded: it fires again (Task 2, `Moving_the_time_later_allows_another_today`).
3. Someone registers an address on the server's own network: refused (Task 4, `Refuses_addresses_that_are_not_push_services`).
4. A sign-in overlaps a time zone change: the zone survives (Task 2, `Identity_updates_do_not_undo_the_time_zone`).
5. One device's push service hangs or fails: other people still get theirs (Task 3, `One_failure_does_not_stop_the_others`).

## File map

| Path | Responsibility |
|---|---|
| `src/api/Streak.Modules.Reminders/ReminderRules.cs` | Due, handled date, finished, unfinished names |
| `src/api/Streak.Modules.Reminders/ReminderMessages.cs` | Notification JSON |
| `src/api/Streak.Modules.Reminders/IReminderStore.cs` | Storage contract and its records |
| `src/api/Streak.Modules.Reminders/{PushKeys,PushEndpoint}.cs` | Key parsing, address rules |
| `src/api/Streak.Modules.Reminders/{IPushSender,WebPushSender}.cs` | One send to one device |
| `src/api/Streak.Modules.Reminders/{ReminderRunner,ReminderService}.cs` | One pass; the 30-second loop |
| `src/api/Streak.Modules.Reminders/RemindersEndpointRouteBuilderExtensions.cs` | Routes |
| `src/api/Streak.Modules.Persistence/{ReminderSettings,PushSubscription,EfReminderStore}.cs` | Tables and storage |
| `src/web/public/push-worker.js` | The three worker events |
| `src/web/src/lib/reminders.svelte.ts` | Device state, subscribe, repair, icon number |
| `src/web/src/lib/ui/Reminders.svelte` | The Settings section |

---

### Task 1: Rules and message

**Files:** Create `ReminderRules.cs`, `ReminderMessages.cs`, `ReminderConstants.cs`. Test: `ReminderRulesTests.cs`, `ReminderMessagesTests.cs`. Link `src/web/test-vectors/streak.json` into the test project's output.

**Interfaces, produces:**
- `ReminderRules.ToLocal(DateTimeOffset now, string timeZoneId) -> DateTime?` (null for an unknown zone)
- `ReminderRules.IsDue(TimeOnly time, DateOnly? handled, DateTime local) -> bool`
- `ReminderRules.HandledAfterChange(TimeOnly time, DateTime local) -> DateOnly?` (today if the time has passed, else null)
- `ReminderRules.IsFinished(SyncSubject, SyncEntry?, DateOnly) -> bool`
- `ReminderRules.UnfinishedNames(IEnumerable<SyncSubject>, IEnumerable<SyncEntry>, DateOnly) -> IReadOnlyList<string>`
- `ReminderMessages.Daily(IReadOnlyList<string> names, DateTime local) -> PushText`, `ReminderMessages.Confirmation(TimeOnly) -> PushText`, with `record PushText(string Json, TimeSpan TimeToLive)`

- [ ] **Step 1: Write failing tests.** Due at 20:00 and 21:59, not at 19:59 or 22:00; 23:30 is not due at 00:10; not due when handled today, due when handled yesterday; both New York clock changes; UTC+14 and UTC-11. Finished: every shared vector gives `done` or `fire` = finished and `today-open` = not; deleted habits are ignored; order is `SortOrder`. Titles "1 habit left today" and "4 habits left today"; bodies "Read", "Read and Stretch", "Read, Stretch and Walk", "Read, Stretch, Walk and 2 more". JSON has `web_push: 8030`, top-level `mutable: true`, `notification.navigate`, and `notification.data.left`. Time to live ends at local midnight.
- [ ] **Step 2:** Run `dotnet test --filter FullyQualifiedName~Reminder` in `src/api`. Expected: does not compile.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Same command. Expected: PASS.
- [ ] **Step 5:** Commit `feat(api): reminder rules and message`.

### Task 2: Tables and storage

**Files:** Create the two entities, their configurations, `EfReminderStore.cs`, migration `DailyReminders`. Modify `ApplicationUserConfiguration.cs` (`TimeZoneId` gets `PropertySaveBehavior.Ignore`), `AppDbContext.cs`. Test: `EfReminderStoreTests.cs`.

**Interfaces, produces `IReminderStore`:**
- `GetTimeAsync(userId)`, `SetTimeAsync(userId, time, now) -> bool`, `SaveDeviceAsync(userId, PushDevice, timeZoneId, now) -> TimeOnly?` (null and false mean the user is gone)
- `RemoveDeviceAsync(userId, endpoint)`, `DropDeviceAsync(endpoint)`
- `GetAccountsAsync() -> ReminderAccount(UserId, Time, Handled, TimeZoneId)`: accounts with settings, a zone and a device
- `ClaimAsync(ReminderAccount, DateOnly) -> bool`, `GetUnfinishedAsync(userId, DateOnly)`, `GetDevicesAsync(userId)`

- [ ] **Step 1: Write failing tests.** First device creates 20:00; registering again keeps the time and handled date; first device after the time marks today handled; `Moving_the_time_later_allows_another_today`; moving it earlier does not send today; two overlapping claims give one `true`; a claim after the time changed gives `false`; an endpoint moves between accounts; the eleventh device drops the one unseen longest; removing someone else's endpoint does nothing; deleting the user deletes both tables' rows; `Identity_updates_do_not_undo_the_time_zone`.
- [ ] **Step 2:** Run the filter. Expected: FAIL.
- [ ] **Step 3: Implement**, then `dotnet ef migrations add DailyReminders`. Check that it only creates tables.
- [ ] **Step 4:** Run the filter. Expected: PASS.
- [ ] **Step 5:** Commit `feat(api): store reminder settings and devices`.

### Task 3: Sending and the schedule

**Files:** Create `PushKeys.cs`, `IPushSender.cs`, `WebPushSender.cs`, `ReminderRunner.cs`, `ReminderService.cs`. Test: `PushKeysTests.cs`, `WebPushSenderTests.cs`, `ReminderRunnerTests.cs`.

**Interfaces, produces:**
- `PushKeys.TryCreate(string? publicKey, string? privateKey, string? subject, out string? problem) -> PushKeys?`
- `IPushSender.SendAsync(PushDevice, PushText, CancellationToken) -> PushResult` (`Sent`, `Gone`, `Retry`, `Refused`); never throws except on cancellation
- `ReminderRunner.RunAsync(DateTimeOffset now, CancellationToken)`

- [ ] **Step 1: Write failing tests.** Keys: a real pair works; missing, short, mismatched pair and a subject that is neither `mailto:` nor `https:` each give a problem. Sender, with a fake HTTP handler: 201 `Sent`, 404 and 410 `Gone`, 429 and 503 and a timeout `Retry`, 400 and 403 `Refused`; headers `TTL`, `Urgency: high`, `Topic: daily-reminder`; the token is reused within the hour. Runner: due and unfinished sends to every device; finished sends nothing but claims; `A_second_run_sends_nothing`; `Gone` drops the device; `Retry` is tried 3 times; `One_failure_does_not_stop_the_others`.
- [ ] **Step 2:** Run the filter. Expected: FAIL.
- [ ] **Step 3: Implement.** Claims run one by one, then sends run in parallel. The service logs a failed pass and carries on.
- [ ] **Step 4:** Run the filter. Expected: PASS.
- [ ] **Step 5:** Commit `feat(api): send daily reminders`.

### Task 4: Routes

**Files:** Create `PushEndpoint.cs`, `ReminderContracts.cs`, `RemindersEndpointRouteBuilderExtensions.cs`. Modify `Program.cs`. Test: `ReminderEndpointTests.cs`.

**Interfaces, produces:** the four routes in the spec's table. `503 {"error":"Reminders aren't available right now."}` on `POST /reminders/device` without keys.

- [ ] **Step 1: Write failing tests.** `401` and the missing header on each route; `available: false` without keys and with malformed keys, while `/healthz` and `/auth/me` still work; add, read, change time, remove; `confirm: true` sends once and reports `sent`; without it nothing is sent; `Refuses_addresses_that_are_not_push_services` (http, a port, an IP address, `localhost`, `push.apple.com.evil.com`, user info, too long); bad keys, zone and time give `400`.
- [ ] **Step 2:** Run the filter. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run the filter. Expected: PASS.
- [ ] **Step 5:** Commit `feat(api): reminder routes`.

### Task 5: Server setup and full check

- [ ] **Step 1:** Add to `docs/vps-deploy-steps.md`: create the pair, add the three `Vapid__` values, restart, keep the pair. Update `.env.example`.
- [ ] **Step 2:** Update SCHEMA §2.1 and §2.5, ADR-0004, and the API part of `CLAUDE.md`.
- [ ] **Step 3:** Run `dotnet test` in `src/api` and `node src/scriptable/test/server.mjs` against a running API. Expected: PASS.
- [ ] **Step 4:** Commit `docs: reminder setup`, push, and mark the API pull request ready.

### Task 6: Service worker script

**Files:** Create `src/web/public/push-worker.js`. Modify `vite.config.ts` (`workbox.importScripts: ['push-worker.js']`). Test: `src/web/src/lib/pushWorker.test.ts`.

- [ ] **Step 1: Write failing tests**, running the script against a fake `self`: `push` shows title, body and tag, and sets the icon number to `data.left`; it uses `event.notification` when there is no data; unreadable data still shows "Streak"; a badge failure still shows the notification; `notificationclick` focuses an open window or opens `/`; `pushsubscriptionchange` posts the new subscription, and does nothing without one it can build.
- [ ] **Step 2:** Run `npx vitest run src/lib/pushWorker.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run it again, then `npm run build` and check that `dist/sw.js` imports the script. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): show reminder notifications`.

### Task 7: Device state

**Files:** Create `src/web/src/lib/reminders.svelte.ts`. Modify `api.ts`, `main.ts`, `sync.svelte.ts` (sign-out and "Remove from this device" call `reminders.forget()`). Test: `reminders.test.ts`.

**Interfaces, produces:** `createReminders({ store, auth, storage, env })` with `state` (`guest`, `install`, `unsupported`, `blocked`, `off`, `on`, `stopped`, `unavailable`), `time`, `busy`, `message`, `turnOn()`, `turnOff()`, `setTime(hhmm)`, `forget()`, `start()`.

- [ ] **Step 1: Write failing tests:** each state; `turnOn` asks for permission before any other await; refused and dismissed permission; each row of the spec's "which device is on" table; `turnOff` offline still unsubscribes; the icon number before the time, after it, at zero and when off.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run it. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): turn reminders on and off per device`.

### Task 8: Settings section

**Files:** Create `src/web/src/lib/ui/Reminders.svelte`. Modify `routes/Settings.svelte`, `App.svelte`. Test: `src/web/src/lib/ui/reminders.test.ts`.

- [ ] **Step 1: Write failing tests:** the spec's copy for each state; the switch and time call the right method; errors use `role="alert"`.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement** with the existing `Switch.svelte`.
- [ ] **Step 4:** Run `npm test`, `npm run check`, `npm run build`. Then, in Chromium against a local API, turn it on and send a push to the built worker. Expected: PASS, notification shown.
- [ ] **Step 5:** Commit `feat(web): daily reminder in Settings`.

### Task 9: Documents

- [ ] **Step 1:** ADR-0011 and PRD §7.8 (any unfinished habit; icon number from the reminder time), README and the web part of `CLAUDE.md`.
- [ ] **Step 2:** Commit `docs: record the daily reminder`, then open the web pull request.

## After deploy

- [ ] `curl -s -o /dev/null -w '%{http_code}' https://api.habit.datmai.net/reminders` prints `401`, before the web pull request merges.
- [ ] The spec's "By hand" checks pass on a real iPhone.

## Execution

Native: one session implements the tasks in order, as Dat asked on 2026-12-25 to go straight on to the server half.
