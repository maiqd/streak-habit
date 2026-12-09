# Phase 1 — Frontend-only Streak on GitHub Pages

**Date:** 2026-12-09
**Status:** Draft, awaiting approval (UI/UX and theming sections added after the design exploration)

## Intent and why

Ship a usable Streak app with no server. The user can track habits, see grids and streaks, and use fires entirely on their device. Login exists in the UI but is disabled; a "Use without login" button enters the app. Accounts, sync, reminders and the API come in phase 2.

Why: the PRD and ADR-0002 already make the client local-first, so phase 1 is the client half of the design. It gets a real, installable app in front of the user quickly and cheaply, with no VPS, database or auth work.

## Goals

- Installable PWA at `https://habit.datmai.net`, hosted on GitHub Pages, free.
- All PRD §7.1–7.5 behavior that doesn't need a server: subjects (check/quantity), daily logging (today only; fires are the only way to cover a missed day), contribution grid with trailing-60-day intensity, current/best streak, fires, onboarding.
- Works fully offline after first load.
- JSON export and import, because export is the only backup without a server.
- A distinctive, calm UI where checking in is **one tap** (the "Dawn" design below), on iPhone-size and laptop-size screens.
- A theme system: the look is swappable, and users can install theme packs later (phase 1 supports built-in themes plus installing a pack from a file or URL).
- Data is stored in the shape phase 2 sync expects, so turning on accounts needs no data conversion.
- The origin never changes between phases (`habit.datmai.net`), so no one loses local data when the API arrives.

## Non-goals

- No API, auth, sync, push reminders, badge or `/quick` route. These need the server or an unverified iOS storage assumption (ADR-0011) and wait for phase 2.
- No changes to `src/api` beyond leaving it as is.
- No arbitrary-code plugins, no theme marketplace or registry server, no theme sync. Themes are data, not code.
- Only one built-in layout ("sun list") ships in phase 1. The other directions explored (wall calendar, constellations, odometer, pages, trail) are later view packs, not phase 1 work.
- No guest-to-account merge logic. How local data merges on first login is a phase 2 decision.

## Anti-goals

- Anything that makes phase 2 require converting stored data.
- A fake or stub server to make the disabled login "work".
- Losing a user's data silently (a failed import must leave existing data untouched).

## Constraints

- Svelte 5 + Vite 8, plain SPA, no SvelteKit (ADR-0007). `vite-plugin-pwa` for manifest and service worker.
- GitHub Pages has no SPA fallback, so routing is hash-based (`svelte-spa-router`). With the custom domain, Vite `base` is `/`.
- Day boundary: the device's local calendar date (ADR-0012).
- Fires and streaks are derived from entries, never stored (ADR-0012).
- The repo (`maiqd/streak-habit`) is public, so Pages is free. `habit.datmai.net` is confirmed free to point at Pages.
- `src/web` is currently the untouched Vite + Svelte template (`Counter.svelte`, default hero and logo assets). Replace it; there is no existing app code to preserve.
- The existing `deploy.yml` deploys the API image to a VPS on every push to `master` and would fail without the secrets.

## Approaches considered

**Hosting**
1. `maiqd.github.io/streak-habit`. Quickest, but needs a subpath `base`, and moving to `habit.datmai.net` later strands local data (storage is per origin).
2. **Chosen:** `habit.datmai.net` on Pages from day one. One DNS record and a `CNAME` file. The origin stays the same in phase 2, so data survives.

**Phase 2 shape (direction only)**
- UI served by the API container (the current Dockerfile) versus UI staying on Pages with an API-only VPS. **Chosen:** UI stays on Pages permanently; the API lives at `api.datmai.net` (same-site as the UI) with cookie auth. See ADR-0013.

**Local storage**
- IndexedDB versus a `localStorage` JSON blob. **My call:** `localStorage` behind a small store module. The data is tiny (a few subjects times a few hundred days), reads are synchronous, and the module boundary lets us swap to IndexedDB later without touching UI code. Revisit if size or iOS eviction becomes a problem.

## Design

### Shape of the app

- Routes: `#/login`, `#/` (tracker). First launch with no data and no mode shows login; `Use without login` sets `mode = "guest"` and goes to onboarding, then the tracker. Returning guests skip login.
- Login page: the Google, password and passkey controls are rendered but disabled (grayed) with a short "Accounts coming soon" note. Only `Use without login` is active.
- UI source: the Dawn mockup in `docs/design/dawn-v3-mockup.html` (iPhone, one-tap-after state, and Mac). `docs/streak-tracker.html` is only a reference for the streak/fire logic; its look is not ported. `docs/login.html` is a reference for the login fields. Shared pieces: sheet, toast, habit row, day-circle history.

### Data (sync-ready, ADR-0012)

Stored as one versioned JSON document under a single key:

- `schemaVersion`
- `mode`: `"guest"`
- `subjects[]`: `id` (GUID), `name`, `type` (`check`|`quantity`), `unit`, `goalHistory` (a list of `{ from, goal }`, where `from` is the local date the goal took effect and `goal` may be null; the last item is the current goal), `sortOrder`, `createdAt`, `updatedAt`, `deletedAt`
- `entries[]`: `id` (GUID), `subjectId`, `date` (local `YYYY-MM-DD`), `value`, `isFireFilled`, `createdAt`, `updatedAt`, `deletedAt`
- `onboardingSeen`, `fireExplainerSeen`

Deletes set `deletedAt` and bump `updatedAt`; reads filter deleted rows; the 90-day tombstone purge runs on app start. `value` and every `goal` are rounded to 2 decimal places on write.

### Logging rules

- Only today can be logged, edited or cleared. Past days are read-only in the grid.
- The one action allowed on a past day is spending a fire on an empty one. My calls: any empty past day qualifies (PRD §7.4), it costs one fire, it needs fires available, and it can't be undone (spending is final, so the mechanic keeps its weight).
- Nothing stops someone changing their device clock or importing a hand-edited file to backfill. Phase 1 accepts that: the app is private and local-only, and the same would be true of any local-first tracker.

### Streak and fire logic

One pure module (no DOM, no storage) computes, for a subject's entries and a "today" date: day status, current streak (with the same-day grace period), best streak, fires available, and grid intensity (relative to the trailing 60 days). The rules are PRD §6–7.4: a day counts if a check is done, a quantity value is above 0 (or at least the goal if set), or the day is fire-filled; one fire per 5-day streak, capped at 3, minus fire-filled days.

Rule readings (my calls, where the PRD is silent; the test vectors are the source of truth once written):

- The reference for existing behavior is the JavaScript in `docs/streak-tracker.html`. Where it agrees with the PRD, capture its results as vectors; where they disagree, the PRD wins and the difference is noted in the vector.
- A fire-filled day counts as a streak day: it extends the streak and counts toward the next 5-day milestone.
- With a quantity goal set, a day counts only at `value >= goal`; "above 0" applies only when no goal is set. The goal used for a day is the one in effect on that day: the `goalHistory` item with the latest `from` on or before the day. Editing a goal appends `{ from: today, goal }`, so past days keep the goal they were judged by and streaks never change retroactively (decided with the user). Editing a goal back to the same value adds nothing.
- Grid intensity is `value / max` over the trailing 60 days, where max is the largest value in that window (not a percentile).

Because phase 2 will run the same rules in C#, the module is tested against a shared JSON file of test vectors (`src/web/test-vectors/streak.json`). The server can load the same file later.

### Export and import

- Export downloads the document as `streak-YYYY-MM-DD.json`.
- Import validates `schemaVersion` and shape, shows a preview (subject and entry counts, how many rows would be added or replaced), and merges by `id`, keeping the row with the newer `updatedAt`. Any validation failure leaves existing data untouched and shows an error. Tombstones older than 90 days in an imported file are ignored, so an old export can't resurrect purged rows or delete newer live ones; a newer tombstone beats a live local row, as in ADR-0012.

### Export nudge

A small, dismissible banner suggests exporting a backup after 7 days of use or 10 logged entries (whichever comes first), then again every 30 days. In iOS Safari outside an installed app, it also hints to use Add to Home Screen. Export is also always available from a settings menu.

### UI and UX: the Dawn design (default theme)

**Idea.** One shape carries the whole UI: the circle. The sun, the tap target and every day are circles. There is no red "wrong" mark anywhere; a missed day is simply a pale circle.

| Thing | How it looks |
|---|---|
| Done day | Filled circle (theme accent) |
| Day covered by a fire | Ring with a flame |
| Today (open) | Dashed ring |
| Missed day | Pale circle |
| Future day | Fainter pale circle |
| Quantity habit day | Filled circle, opacity scaled `value / max` over the trailing 60 days |

State is never carried by colour alone: done, fire, today and missed also differ in shape (filled, ring+glyph, dashed, pale), and each circle has an accessible label (for example "Mon 7 Dec, done").

**Phone layout (base).** Top bar with the date and a `+` button. A sun hero on a horizon, then one headline, then the habit list. One habit is open at a time and shows 3 weeks of day circles; the others are rows. Every row has the same big circle (48 pt, never below 44 pt), the habit name, a 14-day dot strip, and the current streak number. Tapping a name opens that habit's history and closes the previously open one (the last opened habit is remembered). 20 weeks of history are reachable by scrolling the open habit's calendar back. With many habits, the list scrolls and the sun hero collapses to a slim bar on scroll (my call).

**Laptop layout (from about 900 px wide).** Two columns: left has the sun, headline and every habit as a row with its circle; right shows the selected habit with this week as large circles and a 20-week grid. Keyboard: Up/Down changes the selected habit, Space or Enter toggles today for it, and Tab reaches every control.

**One tap is a hard rule.**
- Check habit: tap the circle and today is done. Tapping again un-does today (today is the only editable day).
- Quantity habit: one tap logs the daily goal (or 1 if no goal is set). Tapping the number opens a small amount entry.
- After a tap: the circle fills, today's day circle fills, the streak number counts up, the sun rises, and a toast shows "<habit> done" with Undo for about 5 seconds. Undo restores exactly the previous value.
- Past days stay read-only except for the fire action: tapping an empty past day offers a sheet, "Cover this day with a fire?", which costs one fire and can't be undone.

**The sun.** Its height is the average completion across today's habits, where a check habit counts 0 or 1 and a quantity habit with a goal counts `min(value / goal, 1)`. It is below the horizon at 0 and fully up at 1, and rises with a short spring animation (none under reduced motion). With 2 habits, finishing one therefore lifts it halfway, which is accurate; with 20 it moves in small steps. With no habits, it sits on the horizon with an "Add your first habit" prompt. Headline by state: nothing done "Let's begin."; some done "N down." (N = habits fully done); all done "The sun is up."

**Accessibility floor.** Text contrast at least 4.5:1 and circles/rings at least 3:1 against their background, in light and dark. Exception, by decision: the default light theme (Dawn) uses the mockup's colours exactly (orange `#ff7a45`, muted `#667099`), which fall below this floor on the sky gradient. Dawn dark, High contrast, and every installed pack still meet it, and install-time checks still reject packs that fail. Respect `prefers-reduced-motion` and `prefers-color-scheme`. All controls are keyboard- and screen-reader-operable.

**Fire explanation.** The first time a fire is earned, a one-time sheet explains it (PRD §7.4). Long-pressing a day circle, or a "?" in settings, opens a short legend of the circle states.

**Empty and first-run states.** No habits: sun on the horizon, "Add your first habit", and the `+` button. First launch shows the login page (disabled controls, `Use without login`), then the PRD §7.5 welcome flow.

**Details settled in review (my calls).**
- **Quantity row.** The big circle is a progress ring. Under the name, the amount reads "2.0 of 3 k" (or just "2.0 k" with no goal). Tapping the ring below the goal logs the goal; tapping it at or above the goal clears today's entry. Tapping the amount text opens the amount entry; entering 0 clears today's entry. Undo works the same for check and quantity habits (it restores the previous value). A quantity habit with no goal counts as done for the sun when its value is above 0.
- **Fires on a row.** The flames after a habit's name are its banked fires (0 to 3), as small lit or dim flames. Earning one shows a toast, "Fire earned", plus the one-time sheet the first time. The entry point for spending a fire is tapping an empty past day circle.
- **Which past days can take a fire.** Only empty days on or after the habit's creation date (local date). Days before it are drawn as blank, not as missed circles, so a new habit doesn't show weeks of pale circles. Past days are read-only, so there is no "later logged" case. A soft-deleted entry counts as no entry.
- **History calendar.** The week starts on Monday in phase 1 (locale-based later). The open habit shows whole calendar weeks: the current week plus the two before. An "Earlier" control or scrolling up loads older weeks in place, up to 20. The laptop 20-week grid is a fixed grid of whole weeks, one column per week.
- **Contrast checking.** A background may be a gradient: every stop is checked, and the worst pair counts. The open-habit panel must be an opaque colour in the pack (no translucency), so the check is exact. Text and graphics are checked against both the background stops and the panel colour, in light and dark.
- **Dark and high-contrast themes.** No mockup exists for these. The builder derives them from the token system under the same contrast rules, and they get the same screenshot review as light Dawn before merge.
- **Headline wording.** "N down." spells N out in English words from one to twenty and uses digits above that. Phase 1 is English only.

### Theming (themes are data, not code)

**Split.** The core owns data and behavior: the store, the pure streak/fire module, actions (`toggleToday`, `undo`, `spendFire`; the amount flow is `openAmount`, a view callback that opens the amount editor, not a value-setting action) and derived values (per-habit status, streaks, sun progress). A theme only draws. Svelte components for a view receive those values and actions through one stable, versioned contract (`themeApi: 1`), so a view can't reach into storage or the network.

**Theme pack** (`*.streak-theme.json`, versioned):
- `id`, `name`, `author`, `version`, `themeApi`.
- `tokens`: colours (light and dark sets), font stacks, radii, spacing, motion durations. Fonts are system stacks or ones bundled with the app; packs can't load remote fonts (offline and privacy).
- `view`: the id of a built-in layout plus its options. Phase 1 ships one view, `sun-list`.
- `assets`: optional SVGs (for example a custom sun or day marks), sanitized on install.

**Applying.** Tokens become CSS custom properties on the root, and the chosen view renders. Switching is live, with no reload. The active theme is set before first paint (a tiny inline script) to avoid a flash. Installed packs live under their own storage key, separate from habit data; the active theme id is a local setting in phase 1 and becomes a synced user setting in phase 2.

**Built-in themes.** Dawn (light and dark variants) and a High contrast theme. The second one proves the engine works with more than one pack.

**Installing.** Settings, Themes, then "Install from file" or "Install from URL" (the URL must allow cross-origin reads; GitHub raw files do). Install validates:
1. JSON schema and `themeApi` support, with a size limit of 200 KB.
2. Contrast: text 4.5:1 and graphics 3:1 for every light and dark pairing. A failing pack is rejected with a message naming the failing pair (my call: reject rather than warn).
3. SVG assets pass an allow-list sanitizer: no scripts, event handlers, external references or `foreignObject`.
Uninstall is always available, and a broken or removed active theme falls back to Dawn.

**Core-enforced guardrails** (a theme cannot override them): the one-tap control always exists with a tap area of at least 44 px; reduced-motion disables sun and fill animations; the fire and past-day rules are not themeable.

**Growth path.** New layouts (wall calendar, constellations, pages, trail, odometer) become additional built-in views that any pack can select, shipped with app releases. If third-party code ever becomes a goal, it would be a new `themeApi` major version with sandboxing, not a change to this one; it is not designed now.

### PWA

`vite-plugin-pwa` generates the manifest (name, icons, `display: standalone`, `start_url: /`) and a service worker that precaches the build for offline use. The update flow prompts for reload when a new version is available. No push handlers in phase 1.

### Deployment

- A new workflow, `pages.yml`, on push to `master`: install, `npm run check`, `npm run build`, upload `src/web/dist` with `actions/upload-pages-artifact`, deploy with `actions/deploy-pages`.
- `src/web/public/CNAME` contains `habit.datmai.net`; DNS gets a `CNAME` record from `habit` to `maiqd.github.io`; HTTPS is enforced in the repo's Pages settings.
- `ci.yml` keeps running on PRs and non-master pushes (API build/test, web build/check).
- `deploy.yml` (API image to the VPS) is switched to `workflow_dispatch` only, so it stops running on every push until phase 2. My call: this assumes no VPS stack is running yet (phase 1 has no server); it ships in the same branch.

### Documentation changes in this phase

- New ADR-0014: themes are data packs (tokens, a built-in view choice, sanitized SVGs) behind a versioned `themeApi`; no third-party code; install-time contrast and SVG checks.
- New ADR-0013: UI on GitHub Pages at `habit.datmai.net`, API at `api.datmai.net` with cookie auth (same-site, CORS credentials for one origin, custom-header or anti-forgery check on writes, versioned sync payload, passkey origin spike).
- Amend ADR-0001, ADR-0005 and ADR-0009 to point at ADR-0013 (static files are no longer served by the API; CD ships an API-only image).
- Update `CLAUDE.md`: architecture (Pages for the UI), commands (`npm test`), and the deploy description.
- PRD gets a new §7.9 Appearance (built-in themes, install a theme pack) and an accessibility line in §8 (contrast floor).
- PRD gets a short "Phases" note: phase 1 scope as above, phase 2 adds accounts, sync, reminders, `/quick` and the badge.
- The `Dockerfile` web stage and `Streak.Api` static-file code stay until phase 2, where they are removed.

## Testing

- `vitest` (a new dev dependency) for the streak/fire module, run against the shared test vectors, plus tests for import validation and the merge-by-`updatedAt` rule.
- Unit tests for theme-pack validation: schema and size limit, the contrast checker (passing and failing pairs), the SVG sanitizer (script, handler, external URL and `foreignObject` cases), and fallback to Dawn when the active pack is missing or invalid.
- Unit tests for the sun-progress function (0 habits, 1, 2 and 20 habits, quantity partial credit, all done).
- `npm run check` (svelte-check + tsc) stays the type gate in CI; `npm test` is added to the web CI job.
- Manual check before calling phase 1 done: install on iOS Safari and Android Chrome from `habit.datmai.net`, add and log subjects offline, export, clear data, import.

## Left to the builder

- Final colour values (they must pass the contrast rule in both modes), spacing, type scale, and the spring and fill animations, following the Dawn mockup.
- The exact theme-pack JSON schema and the component split for the `sun-list` view, within the `themeApi: 1` contract above.
- Icon artwork and manifest colours (the sun on the horizon is the obvious motif).
- Exact test-vector cases (they must cover goal changes mid-streak, the grace period, the 5-day fire milestone and cap, fire-filled days, quantity goals, and local-date edges around midnight).
- Whether to keep `svelte-spa-router` or use a smaller hash-routing helper, provided routes stay hash-based.

## Risks to know

- Guest data lives only on one browser: clearing site data, or iOS evicting storage for a browser-tab (non-installed) session, deletes it. Export is the mitigation, and the app should nudge users to export and install.
- A tombstone purge or schema change must go through `schemaVersion` so old stored data is migrated, not discarded.
- Phase 2 decisions that can still change this design: guest-to-account merge, and whether Identity's passkey origin check allows `habit.datmai.net` against `api.datmai.net`.
