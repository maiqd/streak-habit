# Pause a habit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** Spec approved 2026-12-28. In progress.

**Goal:** Let someone pause a habit so its streak waits, with no fires spent and no reminders, until they resume it.

**Architecture:** Each habit carries a list of pauses, synced as part of the habit like its goal history and stored in its own table. The streak rule skips empty paused days. The app's view model separates paused habits from the rest, so every layout and count follows from one place.

**Tech Stack:** .NET 10, EF Core SQLite, FluentValidation, xUnit; Svelte 5, TypeScript, Vitest; the Scriptable widget. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-28-pause-habit-design.md`

## Global Constraints

- Two pull requests: Tasks 1 and 2 (server, with the spec and this plan), then Tasks 3 to 6. The second merges only after the first is deployed, because today's server drops pauses.
- A pause is `{ from, to }`. `from` is the first paused day. `to` is the day of resuming and is not paused; null while running. A date is paused when `from <= date` and (`to` is null or `date < to`).
- `schemaVersion` stays 1. In `POST /sync`, a missing `pauses` keeps the stored ones and `[]` clears them. The server always sends the list.
- The server accepts `from` from 2000-01-01, `to` null or after `from`, and unique `from` per habit. Message: `A pause is invalid.`
- A done or fire day stays done or fire on a paused date.
- Shared vectors with pauses are added in Task 3, not before, because the app and the widget run every vector.

## Review Focus

1. An app tab opened before the update renames a paused habit: the pause survives (Task 1, `Missing_pauses_keep_the_stored_ones`).
2. An updated app still holds rows saved before it knew pauses and edits one: it must send no `pauses` rather than `[]` (Task 4, `leaves pauses out when the row has none`).
3. Every habit is paused: no "Add your first habit" screen and no reminder (Task 5, `all paused`; Task 2, `Paused_habits_are_left_out`).
4. Move up on a habit whose neighbour is paused: it moves past it instead of seeming to do nothing (Task 4, `moves past a paused habit`).
5. Pause and resume on the same day, or resume after flying west across the date line: the pause disappears and does not block syncing (Task 4, `resume on or before the first day removes the pause`).

## File map

| Path | Responsibility |
|---|---|
| `src/api/Streak.Modules.Sync/{SyncContracts,PushRequestValidator,SyncMerge,SyncConstants}.cs` | Wire shape, checks, merge |
| `src/api/Streak.Modules.Persistence/SubjectPause.cs`, `Configurations/SubjectPauseConfiguration.cs`, migration `SubjectPauses` | Table |
| `src/api/Streak.Modules.Reminders/ReminderRules.cs` | Paused habits are not named |
| `src/web/src/lib/domain/{types,streak,actions,sync,transfer}.ts` | Rule, pause and resume, wire, import |
| `src/web/src/lib/viewModel.ts` | `habits` without paused ones, plus `paused` |
| `src/web/src/lib/ui/HabitStory.svelte`, `src/web/src/views/shared/PausedGroup.svelte` | Buttons; the group on Home |
| `src/scriptable/widget.src.js` | The widget's copy of the rule |

---

### Task 1: Store and sync pauses

**Files:** Modify the Sync files above, `Subject.cs`, `SubjectConfiguration.cs`, `AppDbContext.cs`, `SyncRowMapping.cs`, `EfSyncStore.cs`. Create `SubjectPause.cs`, its configuration and the migration. Test: `PushRequestValidatorTests.cs`, `SyncMergeTests.cs`, `EfSyncStoreTests.cs`, `SyncEndpointTests.cs`.

**Interfaces, produces:**
- `record SyncPause(DateOnly From, DateOnly? To)`
- `SyncSubject` gets a last parameter `IReadOnlyList<SyncPause>? Pauses = null`
- Entity `SubjectPause { UserId, SubjectId, StartsOn, EndsOn }`, key (`UserId`, `SubjectId`, `StartsOn`), cascades from its subject; `Subject.Pauses`

- [x] Tests, validator: a running pause, a finished pause, `[]` and null pass. `to` equal to or before `from`, `from` before 2000-01-01, and two equal `from` fail with `SyncConstants.InvalidPause`.
- [x] Tests, merge: `Missing_pauses_keep_the_stored_ones` (a newer row with null pauses changes the name, keeps the pause, and is returned to the sender); `An_empty_list_clears_pauses`; `A_change_of_pauses_alone_is_a_change`; `A_new_row_without_pauses_is_not_echoed`.
- [x] Tests, store: pauses round-trip; ending a pause updates the same row; an empty list deletes the rows.
- [x] Test, endpoint: `GET /sync` returns `"pauses":[]` for a habit without any; a body without `pauses` is accepted.
- [x] Run `dotnet test --filter "Sync|PushRequest"`: they fail. Implement. Load both lists with `AsSplitQuery()`. Update pauses in place, as goals are.
- [x] `dotnet ef migrations add SubjectPauses --project Streak.Modules.Persistence --startup-project Streak.Modules.Persistence`. It must only create `SubjectPauses`.
- [x] Run again: they pass. Commit.

### Task 2: Leave paused habits out of the reminder

**Files:** Modify `ReminderRules.cs`, `EfReminderStore.cs`. Test: `ReminderRulesTests.cs`, `EfReminderStoreTests.cs`.

**Interfaces, produces:** `ReminderRules.IsPaused(SyncSubject, DateOnly) -> bool`. `IsFinished` does not change.

- [x] Tests: `Paused_on_and_after_the_first_day_until_the_day_of_resuming`; `Paused_habits_are_left_out` (rules and store, also when all are paused).
- [x] The shared-vector test reads an optional `pauses` on the subject. For a day expected `paused` it asserts paused and not finished; for `missed` or `today-open` it asserts not paused. So Task 3 needs no change under `src/api`.
- [x] Implement, include `Pauses` in the store's query, run `dotnet test`: all pass. Update SCHEMA §2.3 and the sync and reminder lines in CLAUDE.md. Commit. **End of the first pull request.**

### Task 3: The streak rule, in the app and the widget

**Files:** Modify `src/web/test-vectors/streak.json`, `domain/types.ts`, `domain/streak.ts`, `src/scriptable/widget.src.js`, then rebuild the widget. Test: `streak.test.ts`, `src/scriptable/test/widget.test.mjs`.

**Interfaces, produces:** `interface Pause { from: LocalDate; to: LocalDate | null }`; `Subject.pauses?: Pause[]`; `DayStatus` gains `'paused'`; `isPaused(subject: Subject, date: LocalDate): boolean` in `streak.ts`.

- [ ] Vectors: `pause-mid-streak` (5 done, 3 paused, 2 done: streak 7, fires 1); `pause-running` (streak unchanged, today `paused`); `done-then-paused` (day `done`); `resume-then-miss` (streak 0); `miss-before-pause` (day `missed`, streak 0); `fire-before-pause` (the fire day counts); `fire-across-pause` (3 done, pause, 2 done: fires 1); `two-pauses`; `goal-not-met-while-paused` (day `paused`).
- [ ] Implement: `status` returns `kind(date) ?? (isPaused ? 'paused' : …)`. In the walk, an empty past day resets the streak only when it is not paused. `canSpendFire` is false on a paused day.
- [ ] Run the web and widget rule tests: they pass. Commit.

### Task 4: Pause and resume, sync, import

**Files:** Modify `domain/actions.ts`, `domain/sync.ts`, `domain/transfer.ts`. Test: their test files.

**Interfaces, produces:** `pauseSubject(doc, sid, now): StreakDoc`; `resumeSubject(doc, sid, now): StreakDoc`. Both return the same doc when there is nothing to do.

- [ ] Tests, actions: pausing adds `{ from: today, to: null }`; pausing twice changes nothing; resuming sets `to` to today; `resume on or before the first day removes the pause`; pausing again on the day of resuming reopens the last pause, so starts stay unique; `moves past a paused habit`.
- [ ] Tests, sync: `toPushBody` sorts pauses, drops ones with `to <= from` or a repeated `from`, and `leaves pauses out when the row has none`.
- [ ] Tests, import: a file without `pauses` imports; one with a malformed pause is refused with the existing subject message.
- [ ] Implement, run, commit.

### Task 5: The app's screens

**Files:** Modify `viewModel.ts`, `HabitStory.svelte`, `Home.svelte`, `Legend.svelte`, `labels.ts`, `DayCircle.svelte`, the five views, `ViewChrome.svelte`. Create `views/shared/PausedGroup.svelte`. Test: each view's test, `viewModel.test.ts`, `sheets.test.ts`, `Home.test.ts`.

**Interfaces, produces:** `ViewModel.paused: PausedVM[]`, where `PausedVM = HabitVM & { since: LocalDate }`. `ViewModel.habits` no longer holds paused habits, so the sun, headline, counts, at risk and icon number need no change of their own.

- [ ] Tests: a paused habit is in `paused` only, also when it was done today; headline `All paused.` when only paused habits are left; every layout shows the group and no tick circle for it; tapping a row opens the story; `all paused` shows no "Add a habit" screen; the story shows `Pause` with "Your streak waits until you resume." or `Resume` with "Paused since 28 Dec".
- [ ] Day label `paused`. The circle is an outline with a short bar. Legend text: "Paused (your streak waits)".
- [ ] `Home` looks in both lists when it opens a story or a fire sheet.
- [ ] Implement, run `npm test` and `npm run check`, look at all five layouts in light and dark, commit.

### Task 6: The widget and the documents

**Files:** Modify `widget.src.js`, `docs/iphone-widget-guide.md`, PRD §7.1, §7.3, §7.8, §7.10 and §11, ADR-0012, CLAUDE.md. Test: `widget.test.mjs`.

- [ ] Tests: paused habits are in neither the list nor the counts; all paused shows "All paused" and "Resume a habit at habit.datmai.net."
- [ ] Implement in `prepare` and `draw`, run `build.mjs`, run the widget tests.
- [ ] The guide says that an older script shows a paused habit as unfinished with a broken streak, and how to update it. Commit. **End of the second pull request.**

## By hand, after both are live (Dat)

1. Pause a habit in the app and check that it appears paused on another device.
2. Paste the new script into Scriptable and check that the paused habit is gone from the widget.
