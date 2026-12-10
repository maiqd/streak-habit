# Theme fx, layouts and daily mix: design

Status: approach A and the build order approved by the user. Mockup: `docs/design/streak-fire-mockup.html`. Full detail is written for step 1; steps 2 and 3 are outlines, to be detailed when they start.

## Intent

The streak (the fire) is what keeps the user coming back, so the UI should make a streak at risk and a streak saved feel real. The user also wants the app to feel fresh: more themes, more animation, and an optional "surprise me each day". The current UI (Sunrise theme, Sun list layout) must stay available and stay the default.

## Goals / non-goals / anti-goals

- Goals: more built-in palettes; selectable animation styles; layout as a user choice; a date-seeded daily mix; a streak-at-risk signal.
- Non-goals: packs shipping their own CSS, keyframes or scripts; sync of appearance settings (phase 2); per-habit appearance.
- Anti-goals: changing how Dawn, High contrast or Sunrise look or behave by default; breaking installed packs; any motion when `prefers-reduced-motion: reduce`.

## Approaches (decided)

- **A (chosen):** packs carry `fx` as fixed enum names; layout is a user setting and the pack's `view` is only a default.
- B: packs colours-only, animation and layout app-only. Rejected: shared packs can't set their feel.
- C: packs define animations. Rejected: needs sanitising and is far more work.

## Order

1. Theme foundation (detailed below).
2. Appearance sheet and daily mix (outline).
3. Layouts: Fire hero first (carries the at-risk signal), then Tile grid, Focus, Heat rows, each its own change; at-risk hint for Sun list alongside (outline).

## Step 1: theme foundation

### Pack schema: additive, stays `themeApi: 1`
Correction to the mockup, which said "bump to 2": `parseThemePack` rejects any `themeApi` other than 1, so bumping would invalidate every installed pack. Instead add optional fields; unknown keys are already ignored by the parser, so new packs also load on older builds.

- `tokens.light|dark.flame2?: #rrggbb` (inner flame colour). Default: the accent lightened (or `#ffd36b`).
- `tokens.light|dark.risk?: #rrggbb` (streak-at-risk colour). Default: `accent`.
- `fx?: { flame?: Flame; tap?: Tap }` where `Flame = 'flicker'|'sway'|'sparks'|'pulse'|'hue'`, `Tap = 'pop'|'burst'|'stamp'|'confetti'|'rays'|'flip'`. Defaults: `flicker`, `pop` (today's behaviour). Unknown or non-string values are a validation error, never passed to CSS.
- `view.id` stays `'sun-list'` for now; it widens to the layout ids in step 3.
- `risk` joins the contrast checks against `panel` and `bg` (large-text threshold) for non-exempt themes; Dawn light and Sunrise stay exempt as today.

### Applying fx
- `themeVars` emits `--flame-2` and `--risk`. `applyTheme` sets `data-flame` and `data-tap` on the root; CSS in `Flame.svelte` and `TapCircle.svelte` keys off them (as in the mockup). The existing `--rise`/`--fill` motion tokens are untouched.
- `Flame.svelte` gains the new styles and spark particles; `TapCircle.svelte` gains confetti, rays and flip. Particles are created in the component from a fixed count, not from pack data.
- Everything animated sits inside `prefers-reduced-motion: no-preference`; reduced motion gets the static lit/unlit flame and no tap animation beyond the colour change.

### Built-in packs
- Existing Dawn, High contrast and Sunrise: unchanged colours; fx defaults give today's behaviour. Add `flame2`/`risk` values (mockup values are placeholders to check; Sunrise risk `#b8431a`).
- New: Neon, Matcha, Aurora, Bubblegum, Ink, with the palettes, fonts and default fx from the mockup. Fonts must be added to the app's font loading (Syne, Young Serif, Unbounded, Shrikhand, Playfair Display) or fall back to the stack; builder decides self-host vs Google Fonts (check the CSP and offline PWA caching: the app is offline-first, so prefer self-hosting).
- New packs must pass `contrastIssues`; where a palette can't (Neon yellow-on-dark is fine, Bubblegum pink accent likely isn't), either adjust it or mark it exempt like Sunrise, with a note.

### Tests
Schema tests for the new fields (valid, invalid enum, missing = defaults, old pack still valid); `themeVars` test for the new variables; contrast tests for the new packs.

## Step 2 outline: appearance sheet and daily mix
- A sheet opened from the sun list header (✦ in the mockup, on the Settings route too): layout, theme, daily mix toggle, and "rotate" choices (theme, animations, layout; layout off by default).
- Settings stored in localStorage next to the active-theme key, not in the synced doc (phase 2 can move them).
- Daily pick: hash of the local date (`toLocalDate`) plus a per-field salt, as in the mockup. Pure function with a unit test (same date gives same result; different dates vary). The mix only ever picks among installed themes and the fixed fx lists. Open point: a per-theme "pairs well" list so the mix doesn't combine clashing effects; the builder may skip it for v1.
- A mixed day must still pass contrast, so the mix draws only from themes that do.

### Step 2 as built (decisions taken while implementing)
- UI lives in a **Daily mix section on the Settings route** (`DailyMix.svelte`); the mockup's quick ✦ sheet on the home header is deferred, since the theme list already sits in Settings.
- Settings stored under `streak.appearance` as `{on, rotate:{theme, fx}}`; the layout option is absent until step 3 adds a second layout.
- The pool is **every listed theme** (built-in and installed). The "only themes that pass contrast" filter was dropped: it would have excluded Sunrise and Dawn light, which the user wants in rotation, and installed packs already pass contrast at install.
- Flame and tap are picked from the full lists independently of the theme (no "pairs well" list).
- `paintAppearance` runs at start, on every `store.tick()` (midnight, visibility) and after a theme change. Known limit: the pre-paint script replays the last painted palette, so on the first open of a new day the previous day's look can show for a moment before the store repaints.

## Step 3 outline: layouts
- Layout registry keyed by id (`sun-list` default, `fire-list`, `tile-grid`, `focus`, `heat-rows`), all reading the same view model; the router/view chooses by the user setting.
- Fire hero: flame, streak number and the three states (open / at risk / saved) from the mockup. "At risk" = after a configurable evening hour (default 18:00 local) with at least one habit undone and a streak above 0. The client decides the day, as in ADR-0012.
- Sun list at-risk hint (opt-out): a "2 left tonight" line and streak numbers in `--risk` in the evening; unchanged by day.
- Each remaining layout is its own change with its own tests; keyboard and screen-reader behaviour must match Sun list.

## Left to the builder / open points
- Exact `flame2`/`risk` defaults; font loading; whether to include "pairs well".
- Desktop (LaptopLayout) behaviour per layout; the mockup is phone-only.
- Decided (user, 2026-12-10): the Fire hero's single number is the **count of habits at risk** (undone today, streak above 0, after the evening hour), not the longest streak. Per-habit streaks stay on the rows. Before the evening hour (nothing at risk yet) the hero needs a calm state; the builder proposes it in step 3 (mockup shows "N to go today").

### Step 3 as built (decisions taken while implementing)
- Layouts: `sun-list` (default, unchanged), `fire-list`, `tile-grid`, `focus`, `heat-rows`. The choice is `streak.layout`; `Home` picks the view with `effectiveLayout` (re-read when the day changes) and every view takes the same `ViewProps`. Layout is chosen in Settings (radio group) and can rotate in the daily mix ("Rotate layouts", off by default).
- Pack `view.id` stays `'sun-list'` only: a pack cannot select a layout (layout is a user setting, as decided in approach A).
- At risk = not done today, streak above 0 (the view model's `atRisk`); evening = local hour 18 or later (`EVENING_HOUR`, a constant, not configurable). The store ticks at 18:00 as well as midnight so the state appears without a reload.
- Fire hero number = count at risk in the evening; before then it counts habits to go; when everything is done it shows a check and "Streak saved". Tile grid, Focus and Heat rows show the same state in a one-line summary and a risk border on the at-risk habit.
- Sun list: an opt-out "Evening streak warning" (setting `streak.riskHint`, default on) adds "N left tonight" and tints the at-risk streak numbers after 18:00. The other layouts always show risk.
- Focus advances to the next undone habit 700 ms after a completing tap. Alternative layouts are phone-width (max 480 px) and have no laptop two-column or keyboard behaviour; the Sun list keeps both.
- Not done: the quick ✦ appearance sheet; a per-habit calendar or history inside the new layouts (tapping a name opens the edit sheet).
