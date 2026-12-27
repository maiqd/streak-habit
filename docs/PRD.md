# Product Requirements Document — Streak

**Status:** Draft
**Owner:** (you)
**Last updated:** 2026-12-24

## 1. Summary

Streak is a lightweight, mobile-first habit tracker. Users define "subjects" (things they want to do daily — either a simple check-off or a measured quantity like hours or steps), log them once a day, and maintain a visual streak. Missing a day breaks the streak unless the user spends a banked "fire" — a limited, earned resource — to cover the gap. The app is delivered as an installable PWA with its own backend for account sync and push-based reminders.

**Phases.** Phase 1 is frontend-only on GitHub Pages: local data, grids, streaks, fires, themes and export/import, with login shown but disabled ("Use without login"). Phase 2 adds accounts, sync, the iPhone widget, reminders, `/quick` and the badge. See ADR-0013 and ADR-0015.

## 2. Problem Statement

Most habit trackers are either too heavyweight (goal templates, social features, subscriptions) or too disconnected from daily use (no reminder, no visual payoff for consistency). This product intentionally optimizes for one thing: making the daily check-in fast, visual, and slightly game-ified — without turning into a full gamification/social product.

## 3. Goals

- A daily check-in should take under 3 seconds from opening the app.
- The GitHub-style contribution grid should make consistency (and gaps) immediately visible.
- The "fire" mechanic should reward real consistency without letting one missed day destroy months of history.
- The app should work offline and feel instant — no action should visibly wait on a network call.
- The app should be usable across devices via a real account (not locked to one browser's local storage).

## 4. Non-Goals (for this version)

- No social features (following, sharing, leaderboards).
- No habit "templates" or coaching content.
- No complex analytics dashboards beyond the grid and basic stats.
- No real-time multi-user collaboration on the same subject.

## 5. Target Users

Primarily a single user (or a small handful of people, each with their own private account) who wants a private, fast, no-friction daily tracker — not a social or team product.

## 6. Core Concepts

| Concept | Definition |
|---|---|
| Subject | A thing being tracked daily (e.g. "Guitar practice", "Steps"). Has a type: `check` or `quantity`. |
| Check subject | Logged as done/not-done for a given day. |
| Quantity subject | Logged with a numeric value per day (e.g. hours, steps). Optionally has a daily goal; if set, a day only counts once the value meets the goal. |
| Streak | Consecutive days (ending today, with a same-day grace period) where a subject was logged (or fire-filled). |
| Fire | An earned "streak save." One fire is banked per 5-day streak, capped at 3 per subject. Spending a fire retroactively marks a missed day as covered, preserving the streak, without fabricating a real log entry. |
| Best streak | The longest streak ever achieved for a subject, retained even after the current streak resets. |

## 7. Functional Requirements

### 7.1 Subjects
- Users can create a subject with a name and a type (`check` or `quantity`).
- Quantity subjects have an optional unit label (e.g. "hrs", "steps") and an optional daily goal.
- Users can edit a subject's name, unit, and goal after creation. Type is not editable after creation. A goal change applies from that day forward; past days keep the goal they were judged by, so streaks don't change retroactively.
- Users can delete a subject (with confirmation), which removes all its history on every device (soft-deleted and synced, ADR-0012).
- Users can reorder subjects (move up/down).
- Users can pause a subject and resume it later. A pause starts today and runs until the user resumes it; there is no limit. Paused subjects move to a "Paused" group at the bottom of every layout and are left out of the day's counts.

### 7.2 Daily logging
- Check subjects: single tap marks today done/undone.
- Quantity subjects: tapping opens a numeric input for today's value; existing values can be edited or cleared.
- Only today can be logged, edited or cleared. Past days are read-only; the only way to cover a missed past day is to spend a fire (§7.4).
- A `/quick/:subjectId` route (with a value variant for quantity subjects) sets today done immediately and shows a confirmation with Undo. It never toggles, so reloads are safe (ADR-0011).

### 7.3 Streak & grid
- Each subject displays a GitHub-style contribution grid (default: last 7 days compact view, expandable to a scrollable ~20-week history).
- Grid cell intensity for quantity subjects scales relative to the maximum value logged in the **trailing 60 days** (not all-time), so one outlier day doesn't visually flatten future entries.
- Current streak and best-ever streak are both displayed per subject.
- A day counts toward the streak if: a check subject was marked done, a quantity subject's value is greater than 0 (or ≥ goal, if a goal is set), or the day was covered by a fire.
- A paused day that was not logged neither breaks the streak nor adds to it, and can't be covered by a fire. A day logged before pausing still counts.

### 7.4 Fires
- Every full 5-day streak banks 1 fire, up to a maximum of 3 per subject. Spending a fire is final. Fires are derived from the entry history rather than stored (ADR-0012).
- A missed (empty) past day can be covered by spending 1 fire (this is the only way to fill a past day), marking it visually distinct (flame icon) from a real log entry.
- The first time a user ever earns a fire, a one-time explanatory sheet is shown (not repeated). Subsequent fire-earns show a brief toast only.

### 7.5 Onboarding
- First-time users (no existing data, first-ever load) see a short welcome flow explaining: add a subject, log daily, don't break the chain (fires). A CTA leads directly into subject creation. Dismissible; never shown again once seen.

### 7.6 Authentication
- Users can sign in via: Google OAuth, email/username + password, or a passkey (WebAuthn).
- Accounts allow the same data to sync across devices. Without an account, habits stay on the device.
- Signing in on a device that already has other habits asks whether to add them to the account.
- Signing out uploads everything first, then removes the account's habits from the device. It needs a connection.

### 7.7 Sync
- All actions apply instantly to local storage; no user-facing action waits on a network round trip.
- Local state syncs to the backend in the background (debounced), and is pulled on app open.
- The app remains fully usable offline; sync resumes when connectivity returns.
- Settings shows whether everything is uploaded.

### 7.8 Notifications
- Users can opt in to a daily reminder if any subject is unfinished at a time they choose. The time is per account, the on/off switch per device. It needs an account.
- Reminders are delivered via Web Push so they work even when the app is closed, on supported platforms.
- Users can disable reminders at any time.
- Every subscribed device of the user gets the reminder, at most once a day, and nothing is sent when every subject is finished or paused (ADR-0004).
- With reminders on, the installed app icon shows the number of unfinished subjects from the reminder time until the day ends, where the platform supports it (ADR-0011).

### 7.9 Appearance
- The app ships with built-in themes (a default light/dark theme and a high-contrast one) and lets the user switch live.
- Users can install a theme pack from a file or URL, and uninstall it. A pack that fails the contrast or safety checks is rejected with a reason. The core one-tap check-in and the fire rules can't be changed by a theme.

### 7.10 iPhone widget
- Signed-in people can put today's habits and streaks on the iPhone Home Screen and tick them there, without opening an app. It runs in Scriptable, a free third-party app (ADR-0015).
- A tick follows §7.2. For a quantity habit it fills in the goal, or 1 without a goal. An untick only takes back what the widget filled in; an amount entered in the app is never erased. A day covered by a fire can't be changed.
- Ticks work offline and are sent later. The widget says when it needs a new sign-in or has not synced for three days.
- Home Screen widgets come in small, medium and large, with the app's layouts and built-in themes. If not every habit fits, unfinished ones come first.
- Lock Screen widgets are view-only and show how many habits are done. The names of the remaining habits can be hidden there.
- Paused habits are left out of the widget. When every habit is paused, it says so.
- Not in the widget: exact amounts, spending fires, pausing, and adding, editing or reordering habits.

## 8. Non-Functional Requirements

- **Performance:** A small client footprint (Svelte + Vite per ADR-0007, no heavy UI frameworks); the app must render and respond instantly on a mid-range mobile browser.
- **Accessibility:** Text contrast at least 4.5:1 and graphics at least 3:1 in light and dark, except the default light theme, which uses the Dawn mockup's colours and is exempt by decision; state is never shown by colour alone; reduced-motion and keyboard use are supported.
- **Offline-first:** Core logging functionality must work with no network connection.
- **Installability:** Must meet PWA installability criteria (manifest, service worker, HTTPS) on both Android and iOS.
- **Privacy:** Each user's data is private to their account; no data is shared between accounts.
- **Data portability:** Users can export their full data as JSON, and import it back. Import shows a preview, then merges through the normal sync path (ADR-0012).

## 9. Platform Constraints (known, accepted)

- iOS only supports Web Push for PWAs installed to the home screen (iOS 16.4+); it does not work in a regular Safari tab. This will be communicated in-app.
- SQLite (the chosen database, see ADR) does not support multiple concurrently-writing app server replicas; this is acceptable at current expected scale (single VPS, single backend instance).
- The iPhone widget needs iOS 17 and the Scriptable app. iOS decides when widgets refresh, so a tick made on another device can take a while to appear. A new version has to be pasted in by hand.

### Day boundary

The device decides the calendar day: each entry's date is the local date where it was logged. The server stores `TimeZoneId` (refreshed on each sync) only to time reminders. Crossing timezones can duplicate or skip a day, which is accepted (ADR-0012).

## 10. Success Metrics (directional, not instrumented yet)

- % of days with at least one log, per active user.
- Fire usage rate (are fires being used as intended, or never touched/always exhausted?).
- Day-7 and day-30 retention after first subject creation.

## 11. Open Questions

- Should there be a limit on the number of subjects per user, given grid rendering cost?

## 12. Future Considerations (explicitly out of scope now)

- Multi-device real-time sync/collaboration.
- Native home-screen widgets, and a widget for Android. On iPhone, the Scriptable widget (§7.10) covers this.
- Weekly/monthly summary views beyond the contribution grid.
