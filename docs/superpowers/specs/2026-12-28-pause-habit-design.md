# Design: Pause a habit

**Status:** Approved (2026-12-28)  
**Scope:** Pausing and resuming one habit in the app. Covers the streak rules, sync, the daily reminder and the iPhone widget.
**Plan:** `docs/superpowers/plans/2026-12-28-pause-habit.md`  
**Related:** PRD §7.3, §7.4 and the open question in §11; ADR-0012, ADR-0015; `docs/SCHEMA.md` §2.3; sync spec `2026-12-22-habit-sync-design.md`; reminder spec `2026-12-25-daily-reminder-design.md`

## Goal

Someone who travels, is ill or takes a planned break keeps their streak without spending fires, and is not nagged meanwhile.

**Not goals:** habits that repeat only on some days, editing past days, a reason or note for the pause, pausing from the widget.

**It fails if** a paused habit still counts as unfinished anywhere, a pause changes days that are already over, or an older widget or open tab erases a pause.

## Decisions

| # | Question | Recommendation | Main alternative and its cost |
|---|---|---|---|
| 1 | What happens to the streak? | **It freezes.** A 12-day streak is still 12 after the break, and the next tick makes it 13. Paused days earn no fires. | Count paused days as done. The number keeps growing without the habit being done. |
| 2 | When does a pause start? | **Today.** Days already missed still need a fire. | Allow a start in the past. Helps someone who was too ill to open the app, but any missed day could be erased for free, so fires would lose their point. |
| 3 | When does it end? | **When you tap Resume.** | Also a return date. Saves one tap after a trip, but adds a date field, and the habit can come back before you do. |
| 4 | Is there a limit? | **No.** Paused days look different in the history, so a break stays visible. | A maximum length or number of pauses. Stops someone pausing just to avoid a miss, but it also punishes a long illness. |
| 5 | Where do paused habits appear? | **In a "Paused" group below the others**, in every layout. | Greyed out in their usual place. Keeps the order, but mixes habits that need a tap with ones that don't. |
| 6 | One habit, or all at once? | **One at a time.** | Also "Pause all" in Settings. Handy for travel, and easy to add later. |

Dat approved all six recommendations on 2026-12-28.

Decision 4 has a known weak spot: pausing at 23:00 and resuming the next morning avoids a miss without a fire. The app is private and has no leaderboard, so this only affects the person doing it.

## Approaches considered

1. **A list of pauses on each habit (chosen).** Each has a start and an end, stored and synced like the goal history. Past pauses stay known, so old streaks and best streaks stay right.
2. **A single "paused since" field.** Smaller, but resuming would clear it, and the days in between would then turn into missed days.
3. **A special entry for every paused day.** Fits the existing table, but something has to write one each day, even when no device is opened. Older widgets would show those days as done or missed.

## What the person sees

**Habit story** gets a button above Delete:

```
Read
12 day streak              Best 30

[ Pause ]
Your streak waits until you resume.
```

While paused:

```
Read
12 day streak              Best 30
Paused since 28 Dec

[ Resume ]
```

**Home**, in all five layouts:

```
( o )  Stretch                     8
( o )  Walk                        3

PAUSED
  ||   Read    since 28 Dec       12
```

- Tapping a paused habit opens its story. It has no tick circle, so it can't be ticked by accident. Resume first, then tick.
- Paused habits are left out of the sun, the headline, "to go", "at risk", the icon number and the reminder.
- If every habit is paused, the headline is "All paused." and the group shows below it. The "Add your first habit" screen appears only when there are no habits at all.
- In the calendar and the grid, paused days are an outline with a short bar, labelled "paused". The circle legend gets a matching line. They are never shown by colour alone.

Neither button asks for confirmation, because each undoes the other. Resuming on the day you paused removes the pause completely.

## Rules

A pause is `{ from, to }`. `from` is the first paused day. `to` is the day of resuming, which is **not** paused, or null while the pause is running. The device decides the day, as everywhere else (ADR-0012).

| Case | Result |
|---|---|
| A paused day without a tick | Status `paused`. The streak neither grows nor breaks. |
| Done today, then paused | Today still counts. |
| Amount logged below the goal, then paused | The day is `paused`, not missed. |
| Ticked on a paused day by an older widget | Counts as done. The habit stays paused. |
| A day missed before the pause | Still missed. A fire can cover it, also during the pause. |
| A paused day | Can't take a fire, because it doesn't need one. |
| Resume | Today is open again and must be done by midnight. |
| Resume on the same day, or with a date before the start after changing time zones | The pause is removed. |

In the streak calculation only one thing changes: an empty past day resets the streak **unless it is paused**. Five done days still earn a fire when a pause falls between them.

## Data and sync

Each habit gets `pauses`, a list that travels with it like `goalHistory`. On the server it is a new table, `SubjectPauses`: `UserId`, `SubjectId` and `StartsOn` as the key, and a nullable `EndsOn`. The migration only adds this table.

**Older versions must not erase pauses.** An app tab that was left open sends a changed habit without `pauses`:

- A habit sent **without** `pauses` keeps the ones the server has. An **empty list** means there are none.
- `schemaVersion` stays 1. Raising it would stop every widget already pasted from syncing.
- The server always sends `pauses`. Older apps and widgets ignore it.

The server accepts pauses whose start is 2000-01-01 or later, whose end is empty or after the start, and whose starts are unique within the habit. The app leaves `pauses` out for a habit it never received any for, so an app that was just updated can't erase them either. Otherwise it tidies the list before sending, because one rejected row would block all syncing.

Two devices that change the same habit while offline follow today's rule: the newest change to that habit wins as a whole. So renaming a habit on one device can undo a pause made earlier on another, offline device. Goals already work this way.

Exported files include pauses. Files without them still import.

Move up and Move down skip over paused habits, or a tap would seem to do nothing.

## Reminder

The server leaves out habits that are paused on the local date when it picks the names. If only paused habits are unfinished, it sends nothing.

## iPhone widget

The widget gets the same streak rule and leaves paused habits out of its list and counts. If all are paused it says so. It can't pause or resume.

Pasted scripts can't be updated remotely. Until someone pastes the new one, **their widget shows a paused habit as unfinished, and its streak as broken**. This is display only: the widget sends ticks, never habits or streaks, so the app stays right. The widget guide will say this.

## Release order

1. **Server**, with the reminder rule. It must be first, because today's server would silently drop pauses.
2. **App and widget script**, after the server is deployed.
3. Dat pastes the new widget script.

## Testing

- New cases in the shared `streak.json`: a pause in mid-streak, done and then paused, resume and miss, a fire before a pause, a fire earned across a pause, two pauses, a running pause, and a goal not reached on a paused day. The app, the widget and the reminder rule are all checked against them.
- Server: a push without `pauses` keeps them, an empty list clears them, invalid ranges are refused, and paused habits are left out of the reminder.
- App: pause and resume, same-day resume, the Paused group in all five layouts, the all-paused screen, counts and icon number, reordering, import and export.
- By hand on Dat's iPhone: the widget before and after pasting the new script.

## Documents to update when built

PRD §7.1, §7.3, §7.8, §7.10 and §11 (closes the open question), SCHEMA §2.3, ADR-0012 (pauses as part of the habit), CLAUDE.md and the widget guide.
