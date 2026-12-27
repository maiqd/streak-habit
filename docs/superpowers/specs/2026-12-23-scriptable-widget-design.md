# Design: iPhone widget with Scriptable

**Status:** Built. Dat tried it on an iPhone and asked for this change on 2026-12-24.
**Scope:** One script for the [Scriptable](https://scriptable.app) app: Home Screen widgets that tick habits, and view-only Lock Screen widgets. No API or web changes.
**Related:** ADR-0002, ADR-0011, ADR-0012, ADR-0015; `docs/PRD.md` §7.10; sync spec `2026-12-22-habit-sync-design.md`; auth spec `2026-12-20-backend-password-auth-design.md`
**User guide:** `docs/iphone-widget-guide.md`

## Goal

See today's habits and streaks on the Home Screen or Lock Screen without opening the app, and tick habits from the Home Screen. The numbers and rules are the app's.

It has failed if it shows a wrong streak, loses a tick, or overwrites an amount entered in the app.

**Not goals:** ticking on the Lock Screen, typing an exact amount, spending fires, adding or editing habits, reminders.

## Files

| File in `src/scriptable` | What it is |
|---|---|
| `streak-widget.js` | The built script that people paste. Never edited by hand. |
| `widget.src.js` | The source, with places for the font outlines and the themes |
| `glyphs.mjs` | Outlines of Instrument Serif. Scriptable can't load web fonts, so headlines and numbers are drawn from these. |
| `build.mjs` | Joins the three, taking colours from `src/web/src/lib/theme/builtin.ts` |
| `test/` | `phone.mjs` imitates Scriptable; `widget.test.mjs` and `server.mjs` are the tests |

## Look

The widget follows the app's own design: its five layouts, nine built-in themes, sun, flame, circles and display font. Dawn follows the phone's light and dark mode.

The app keeps layout and theme in each browser and does not sync them, so the widget can't know them. Each widget takes them from its **Parameter**, in any order (`tile-grid matcha`). Unknown words are ignored. `DEFAULT_LOOK` in the script applies when a part is missing.

| Habits shown | Small | Medium | Large |
|---|---|---|---|
| `sun-list` | 4 | 5 | 8 |
| `fire-list` | 4 | 5 | 10 |
| `tile-grid` | 4 | 5 | 11 |
| `heat-rows` | 4 | 5 | 11 |
| `focus` | 1 | 1 | 1 |

Habits are in app order. When they don't all fit, unfinished ones come first. Layouts with room for it add "+2 more", and a small cloud while a tick is waiting to be sent. As in the app, an open habit with a running streak counts as at risk from 18:00.

Lock Screen, view only:

- Wide: the headline, "2 of 4 done", and "Left: Run, Water".
- Round: a sun and "2/4".
- Above the clock: "Streak: 2 of 4 done".

`NAMES_ON_LOCK_SCREEN = false` replaces the names with a count.

## Ticking

A tick gives the same result as the circle in the app (`toggleToday`):

| Today | A tap does |
|---|---|
| Check habit | Done, or not done again |
| Amount below the goal, or none | Sets the goal, or 1 without a goal |
| Amount filled in by this widget | Brings back the amount from before |
| Amount entered elsewhere that reaches the goal | Nothing |
| Covered by a fire | Nothing |

Each tap action is named `habit|day|on` or `habit|day|off`. The script applies it only if that is still what the widget would offer now. So a tap on an outdated picture, a double tap, or a tap after midnight on yesterday's picture changes nothing.

## Data

- **On the phone:** one JSON file with the last known habits, entries, and the ids of unsent entries. The widget draws from it when there is no network.
- **Tap:** saved to the file first, then sent. Every save reads the newest file again, because several widgets can run at once.
- **Read:** `GET /sync` with `accountId` and `since`; unchanged state is a 204.
- **Write:** `POST /sync` with the changed entries only, `baseVersion`, and `timeZoneId: null`. It never sends habits.
- **409 or 403:** pull, merge, and send again, at most three rounds.
- **Merge:** the same rules as `lib/domain/sync.ts`: the server wins, except for newer unsent ticks.
- **Day:** the iPhone's local date, as in the app (ADR-0012).

## Sign-in

Running the script inside Scriptable asks for email and password, sends them once to `/auth/token`, and keeps only the tokens, in the Keychain. The same menu has Preview, Sync now, and Sign out. Signing out sends unsent ticks, revokes the token, and deletes the file and the tokens. It warns before anything unsent is lost, also when switching accounts.

A refresh token is replaced on each use, and iOS can wake several widgets together. A lock in the Keychain lets one of them refresh while the others wait for its result.

## When something is wrong

| Situation | The widget shows |
|---|---|
| Never signed in | "Sign in" |
| Sign-in ended | "Sign in again", and how many unsent ticks are kept |
| No sync for 3 days | "Not synced" |
| Offline for less than that | The last known habits |
| File can't be read while the phone is locked | "One moment"; nothing is overwritten |
| No habits | "Add a habit" |

## Refreshing

iOS picks the time. The script asks for 30 minutes from now, 18:00, or 00:01, whichever is first.

## Tests

- `widget.test.mjs` (CI, web job): the built file is up to date; the shared streak vectors; streaks, ticks and merges equal the app's code on random habits.
- `server.mjs` (CI, API job): sign-in, taps, amounts, offline, conflicts, lost answers, expired tokens with three widgets at once, a locked phone, midnight, every layout and size, and sign-out, against the real API with a throwaway database.
- Not covered: how Scriptable draws, and whether iOS passes a tap on. Those need an iPhone. "When Interacting" must be **Run Script**, and rows are kept flat with one image per circle, because taps failed on the phone before both were changed. Which of the two mattered is not known.

## Known limits

- A lost answer to a refresh ends the sign-in only if the widget can't reach the server again within 24 hours (amended 2026-12-27; see the password auth spec). Unsent ticks are kept.
- The tokens give full access to the account, as any sign-in does. They end after 90 days without use.
- Pasted scripts don't update themselves, so the API must stay compatible with old ones.
