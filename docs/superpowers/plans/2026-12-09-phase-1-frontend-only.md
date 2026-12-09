# Phase 1 Frontend-only Streak Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the local-only Streak PWA (Dawn UI, one-tap check-in, installable themes) to GitHub Pages at `habit.datmai.net`.

**Architecture:** Pure TypeScript domain modules (dates, streak/fire rules, actions, persistence, import/export, theme validation) carry all logic and are unit-tested without a DOM. A thin Svelte 5 reactive store wraps them. One built-in view (`sun-list`) renders a view model through a versioned theme contract; themes are validated JSON data applied as CSS variables.

**Tech Stack:** Svelte 5, Vite 8, TypeScript, vitest + jsdom + @testing-library/svelte, vite-plugin-pwa (+ `@vite-pwa/assets-generator`), GitHub Actions Pages.

**Spec:** `docs/superpowers/specs/2026-12-09-phase-1-frontend-only-design.md` (visual reference: `docs/design/dawn-v3-mockup.html`; logic reference: the JS in `docs/streak-tracker.html`).

All paths below are relative to `src/web/` unless they start with `docs/` or `.github/`.

## Global Constraints

- Svelte 5 + Vite 8, plain SPA, no SvelteKit; Vite `base` is `/`; routes are hash-based (`#/login`, `#/`). Use a ~20-line hash router instead of `svelte-spa-router` (the spec allows it; no dependency for two routes).
- Day = the device's local calendar date `YYYY-MM-DD`. Only today can be logged, edited or cleared; past days are read-only except spending a fire on an empty day on/after the habit's creation date.
- Fires and streaks are derived from entries, never stored. 1 fire per 5-day streak (5, 10, 15…), bank capped at 3, a fire-filled day extends the streak and counts toward the next milestone, spending is final.
- Quantity day counts at `value >= goal in effect that day`; with no goal, `value > 0`. Goal edits append `{ from: today, goal }` to `goalHistory`; past days keep their goal. `value` and `goal` are rounded to 2 decimals on write.
- Deletes are tombstones (`deletedAt`, bump `updatedAt`); reads filter them; tombstones older than 90 days are purged on app start.
- Calendar weeks start on Monday. Grid intensity for quantity habits is `value / max` over the trailing 60 days.
- Tap targets at least 44 px (circle 48). Undo toast about 5 seconds. Text contrast 4.5:1, circles/rings 3:1, light and dark. State never by colour alone. Respect `prefers-reduced-motion` and `prefers-color-scheme`.
- Theme pack: JSON, at most 200 KB (200000 bytes), `themeApi: 1`, hex `#rrggbb` colours only, system or bundled fonts only, SVG allow-list sanitizer. Failing contrast rejects the install. Broken or removed active theme falls back to Dawn.
- Export file `streak-YYYY-MM-DD.json`. Export nudge after 7 days of use or 10 logged entries, then every 30 days; dismissible.
- Headline: `N down.` with N in English words one to twenty and digits above; none done `Let's begin.`; all done `The sun is up.`; no habits `Add your first habit`.
- English only. Tests run with `npm test`; the type gate is `npm run check`. If a hook insists that Vite dev/preview servers run in tmux, run them there.
- Dependency risk: confirm each new package supports Vite 8 and Svelte 5 at install time; if `npm install` reports a peer conflict, stop and report it instead of forcing `--legacy-peer-deps`.

## Review Focus

- Stored JSON is corrupt or `localStorage` is unavailable: the app must not wipe data; keep the raw text under a backup key, start empty in memory, and show an error. (Task 6)
- The app stays open across local midnight: "today", the sun and the headline must roll over without a reload. (Task 10)
- Import file with a newer `schemaVersion`, duplicate ids, entries pointing at missing subjects, or two live entries for one subject and date: reject or repair, never corrupt local data. (Task 7)
- Amount entry that is empty, `NaN`, negative, huge, or has more than 2 decimals. (Task 5)
- Hostile theme pack: oversized, missing tokens, 3-digit or `rgb()` colours, SVG with `<script>`, `onload`, `javascript:` or `foreignObject`. (Tasks 8, 9)

---

### Task 1: Tooling and cleanup

**Files:**
- Modify: `package.json`, `vite.config.ts`, `index.html`, `.github/workflows/ci.yml`
- Delete: `src/lib/Counter.svelte`, `src/assets/hero.png`, `src/assets/svelte.svg`, `src/assets/vite.svg`, `public/icons.svg`
- Create: `src/lib/smoke.test.ts`

**Interfaces:** Produces: `npm test` (vitest run, jsdom), `npm run test:watch`.

- [ ] **Step 1:** Add dev deps `vitest`, `jsdom`, `@testing-library/svelte`, `@testing-library/jest-dom`; add scripts `"test": "vitest run"`, `"test:watch": "vitest"`. Configure the `test` block in `vite.config.ts` (`environment: 'jsdom'`, `include: ['src/**/*.test.ts']`, `setupFiles: ['src/test-setup.ts']` that imports `@testing-library/jest-dom/vitest`).
- [ ] **Step 2:** Write `src/lib/smoke.test.ts` asserting `1 + 1 === 2`. Run `npm test` → PASS.
- [ ] **Step 3:** Delete the template files above, replace `App.svelte` with an empty component, set `<title>Streak</title>` in `index.html`.
- [ ] **Step 4:** In `.github/workflows/ci.yml` web job add a step `npm test` after `Build`. Run `npm run check && npm run build` → no errors.
- [ ] **Step 5:** Commit `chore(web): add vitest and remove vite template`.

### Task 2: Domain types and date helpers

**Files:** Create `src/lib/domain/types.ts`, `src/lib/domain/dates.ts`, `src/lib/domain/dates.test.ts`

**Interfaces:** Produces (used by every later task):
```ts
export type LocalDate = string // 'YYYY-MM-DD'
export type SubjectType = 'check' | 'quantity'
export interface GoalChange { from: LocalDate; goal: number | null }
export interface Subject { id: string; name: string; type: SubjectType; unit: string | null; goalHistory: GoalChange[]; sortOrder: number; createdAt: string; updatedAt: string; deletedAt: string | null }
export interface Entry { id: string; subjectId: string; date: LocalDate; value: number | null; isFireFilled: boolean; createdAt: string; updatedAt: string; deletedAt: string | null }
export interface StreakDoc { schemaVersion: 1; mode: 'guest'; subjects: Subject[]; entries: Entry[]; onboardingSeen: boolean; fireExplainerSeen: boolean; firstUsedAt: string; lastExportedAt: string | null; nudgeDismissedAt: string | null }
export interface UndoToken { subjectId: string; date: LocalDate; previous: Entry | null }
// dates.ts
export function toLocalDate(d: Date): LocalDate
export function addDays(date: LocalDate, n: number): LocalDate
export function daysBetween(from: LocalDate, to: LocalDate): number // to - from
export function mondayOf(date: LocalDate): LocalDate
```
All `createdAt`/`updatedAt`/`deletedAt` values are ISO timestamps.

- [ ] **Step 1:** Write tests: `toLocalDate(new Date(2026, 11, 9, 23, 59))` is `'2026-12-09'`; `addDays('2026-12-31', 1)` is `'2027-01-01'`; `addDays('2026-03-01', -1)` is `'2026-02-28'`; `daysBetween('2026-12-01','2026-12-09')` is `8`; `mondayOf('2026-12-09')` is `'2026-12-07'` and `mondayOf('2026-12-13')` is `'2026-12-07'`.
- [ ] **Step 2:** Run `npm test -- dates` → FAIL (module missing).
- [ ] **Step 3:** Implement the four functions with local-time `Date` arithmetic constructed at noon (avoid DST off-by-one).
- [ ] **Step 4:** Run `npm test -- dates` → PASS. Commit `feat(web): domain types and date helpers`.

### Task 3: Streak and fire module with shared test vectors

**Files:** Create `src/lib/domain/streak.ts`, `src/lib/domain/streak.test.ts`, `test-vectors/streak.json`

**Interfaces:** Consumes Task 2 types. Produces:
```ts
export type DayStatus = 'done' | 'fire' | 'missed' | 'today-open' | 'future' | 'before-start'
export interface HabitState {
  streak: number; best: number; fires: number; todayDone: boolean
  status(date: LocalDate): DayStatus
  intensity(date: LocalDate): number // 0..1; check habits: done ? 1 : 0
}
export function goalOn(subject: Subject, date: LocalDate): number | null
export function deriveHabit(subject: Subject, entries: Entry[], today: LocalDate): HabitState
export function canSpendFire(subject: Subject, entries: Entry[], date: LocalDate, today: LocalDate): boolean
```
`entries` may include tombstoned rows; ignore `deletedAt != null`. Start date of a subject = `toLocalDate(new Date(subject.createdAt))`.

Rule decisions (the vectors are the source of truth): replay days from the first entry to `today` chronologically keeping `streak` and `bank`. A done day: `streak++`. A fire-filled day: needs `bank > 0` at that point, `bank--`, `streak++`. A missed past day resets `streak` to 0; today not yet done does not reset it (grace). Every time `streak` reaches a multiple of 5, `bank = min(3, bank + 1)`. `best` is the max streak seen. `fires` is the final `bank`. `canSpendFire` is true when `date` is a `missed` day on/after the start date and replaying with that day fire-filled never needs a fire the bank doesn't have.

- [ ] **Step 1:** Create `test-vectors/streak.json`: an array of `{ name, subject: { type, goalHistory, createdAt }, entries: [{ date, value, isFireFilled }], today, expect: { streak, best, fires, statuses: { [date]: DayStatus } } }`. Cases (name → expected): `empty` (0,0,0); `grace-today-open` (done Dec 6–8, today Dec 9 → streak 3); `five-days-one-fire` (Dec 1–5, today Dec 5 → streak 5, fires 1); `ten-days-two-fires`; `twenty-days-capped` (fires 3); `missed-resets-keeps-best` (done 1–5, miss 6, done 7, today 7 → streak 1, best 5, fires 1); `fire-extends-and-counts` (done 1–3, fire-filled 4, done 5, today 5 → streak 5, fires 1 after spending… set bank so the fire exists: precede with a 5-day run); `quantity-goal-not-met` (goal 3000, value 2000 → status `today-open` or `missed`); `goal-change-keeps-history` (goal 2000 until Dec 5 then 3000 from Dec 6; value 2500 on Dec 4 counts, on Dec 7 does not); `before-start` (days before createdAt are `before-start`); `midnight-edge` (entry Dec 9 only, today Dec 10 → streak 1, `today-open`).
- [ ] **Step 2:** Write `streak.test.ts` that loads the JSON and, for each case, builds `Subject`/`Entry` objects and asserts `streak`, `best`, `fires` and every listed status; plus tests: `canSpendFire` is false for a `before-start` day, false when the bank is 0 at that day, true for yesterday with 2 banked fires; `intensity` for a quantity habit is `value / max-in-trailing-60-days` (value 1500 with max 3000 → 0.5).
- [ ] **Step 3:** Run `npm test -- streak` → FAIL.
- [ ] **Step 4:** Implement `goalOn`, `deriveHabit`, `canSpendFire` in `streak.ts` per the rule decisions above.
- [ ] **Step 5:** Run `npm test -- streak` → PASS. Commit `feat(web): streak and fire rules with shared vectors`.

### Task 4: Sun progress and headline

**Files:** Create `src/lib/domain/progress.ts`, `src/lib/domain/progress.test.ts`

**Interfaces:** Consumes Task 3 `deriveHabit`, `goalOn`. Produces:
```ts
export function completionOf(subject: Subject, entries: Entry[], today: LocalDate): number // 0..1
export function sunProgress(completions: number[]): number // mean, 0 for empty
export function numberWord(n: number): string // 1 -> 'one' … 20 -> 'twenty', 21 -> '21'
export function headline(done: number, total: number): string
```
`completionOf`: check habit 0 or 1; quantity with goal `min(value / goal, 1)`; quantity without goal 1 when `value > 0`, else 0.

- [ ] **Step 1:** Tests: `sunProgress([]) === 0`; `sunProgress([1, 0]) === 0.5`; 20 habits with 1 done is `0.05`; `completionOf` for Steps value 2000 goal 3000 is `2/3` (toBeCloseTo); `headline(0, 4) === "Let's begin."`, `headline(1, 4) === 'One down.'`, `headline(21, 30) === '21 down.'`, `headline(4, 4) === 'The sun is up.'`, `headline(0, 0) === 'Add your first habit'`.
- [ ] **Step 2:** Run `npm test -- progress` → FAIL. Implement the four functions; run → PASS.
- [ ] **Step 3:** Commit `feat(web): sun progress and headline`.

### Task 5: Pure actions (add, edit, delete, toggle, amount, fire, undo)

**Files:** Create `src/lib/domain/actions.ts`, `src/lib/domain/actions.test.ts`

**Interfaces:** Consumes Tasks 2–3. Produces (all pure: return a new doc, never mutate):
```ts
export function newDoc(now: Date): StreakDoc
export function addSubject(doc: StreakDoc, input: { name: string; type: SubjectType; unit?: string | null; goal?: number | null }, now: Date): StreakDoc
export function editSubject(doc: StreakDoc, id: string, patch: { name?: string; unit?: string | null; goal?: number | null }, now: Date): StreakDoc
export function deleteSubject(doc: StreakDoc, id: string, now: Date): StreakDoc // tombstones subject and its entries
export function moveSubject(doc: StreakDoc, id: string, direction: 'up' | 'down', now: Date): StreakDoc
export function toggleToday(doc: StreakDoc, id: string, now: Date): { doc: StreakDoc; undo: UndoToken }
export function setAmount(doc: StreakDoc, id: string, value: number, now: Date): { doc: StreakDoc; undo: UndoToken }
export function parseAmount(text: string): number | null
export function spendFire(doc: StreakDoc, id: string, date: LocalDate, now: Date): StreakDoc | null
export function applyUndo(doc: StreakDoc, token: UndoToken, now: Date): StreakDoc
export function purgeTombstones(doc: StreakDoc, now: Date): StreakDoc
export function recordExport(doc: StreakDoc, now: Date): StreakDoc
export function dismissNudge(doc: StreakDoc, now: Date): StreakDoc
```
Behaviour: `toggleToday` on a check habit creates/clears today's entry (`value: 1`); on a quantity habit below the goal it logs the goal (or `1` with no goal), at or above the goal it clears today's entry. `setAmount(…, 0)` clears. At most one live entry per (subject, date). `parseAmount` returns `null` for empty, non-numeric, negative, `NaN`, `Infinity`, or above `1000000`; otherwise the value rounded to 2 decimals. `editSubject` with a changed goal appends `{ from: today, goal }`; an unchanged goal appends nothing. `spendFire` returns `null` unless `canSpendFire` allows it.

- [ ] **Step 1:** Write tests named: `toggle check creates then clears today`, `toggle quantity below goal logs the goal`, `toggle quantity at goal clears`, `setAmount 0 clears today`, `undo restores the previous entry exactly`, `editSubject goal change appends goalHistory and leaves history days judged by old goal`, `deleteSubject tombstones subject and entries and bumps updatedAt`, `purgeTombstones drops rows deleted over 90 days ago and keeps newer`, `spendFire returns null for a before-start day`, `parseAmount` table: `'2.555'→2.56`, `''→null`, `'-1'→null`, `'abc'→null`, `'1e9'→null`, `'3000'→3000`.
- [ ] **Step 2:** Run `npm test -- actions` → FAIL. Implement; ids via `crypto.randomUUID()`.
- [ ] **Step 3:** Run → PASS. Commit `feat(web): pure domain actions`.

### Task 6: Persistence

**Files:** Create `src/lib/domain/persistence.ts`, `src/lib/domain/persistence.test.ts`

**Interfaces:** Consumes Tasks 2, 5 (`newDoc`, `purgeTombstones`). Produces:
```ts
export const STORAGE_KEY = 'streak.doc'
export const BACKUP_KEY = 'streak.doc.corrupt'
export type LoadError = 'corrupt' | 'unavailable' | 'newer-version'
export function loadDoc(storage: Storage, now: Date): { doc: StreakDoc; error?: LoadError }
export function saveDoc(storage: Storage, doc: StreakDoc): boolean // false when storage throws
```

- [ ] **Step 1:** Tests (in-memory `Storage` stub): empty storage returns `newDoc`; a saved doc round-trips; invalid JSON returns `error: 'corrupt'`, a fresh doc, and copies the raw text to `BACKUP_KEY` without deleting `STORAGE_KEY`; `schemaVersion: 2` returns `error: 'newer-version'` and leaves the stored text untouched; a storage whose `getItem` throws returns `error: 'unavailable'`; `saveDoc` returns `false` when `setItem` throws; loading purges tombstones older than 90 days.
- [ ] **Step 2:** Run `npm test -- persistence` → FAIL. Implement; run → PASS.
- [ ] **Step 3:** Commit `feat(web): safe persistence`.

### Task 7: Export, import, merge and export nudge

**Files:** Create `src/lib/domain/transfer.ts`, `src/lib/domain/transfer.test.ts`

**Interfaces:** Consumes Tasks 2, 5. Produces:
```ts
export function exportFilename(now: Date): string // 'streak-2026-12-09.json'
export function exportDoc(doc: StreakDoc): string
export function parseImport(text: string): { ok: true; doc: StreakDoc } | { ok: false; error: string }
export interface MergePreview { subjectsAdded: number; subjectsReplaced: number; entriesAdded: number; entriesReplaced: number }
export function previewMerge(local: StreakDoc, incoming: StreakDoc, now: Date): MergePreview
export function mergeDocs(local: StreakDoc, incoming: StreakDoc, now: Date): StreakDoc
export function shouldShowNudge(doc: StreakDoc, now: Date): boolean
```
Merge by `id`, newer `updatedAt` wins; incoming tombstones older than 90 days are ignored; a newer tombstone beats a live local row; after merge keep at most one live entry per (subject, date) (newest `updatedAt` wins); drop entries whose subject is missing. `parseImport` rejects non-JSON, wrong shape, and `schemaVersion !== 1` (message mentions the version); it never mutates local data. `shouldShowNudge`: not dismissed or exported within 30 days, and (`firstUsedAt` at least 7 days ago or at least 10 live entries).

- [ ] **Step 1:** Tests: round-trip export → `parseImport`; `parseImport('not json')` and `{schemaVersion: 2}` return `ok: false`; merge keeps the newer row; old incoming tombstone ignored; newer tombstone deletes a live local row; duplicate live entries for one subject/date collapse to the newest; orphan entry dropped; `previewMerge` counts match `mergeDocs`; `shouldShowNudge` false at day 6 with 9 entries, true at day 7, true at 10 entries, false within 30 days of `lastExportedAt` or `nudgeDismissedAt`.
- [ ] **Step 2:** Run `npm test -- transfer` → FAIL. Implement; run → PASS.
- [ ] **Step 3:** Commit `feat(web): export, import and nudge rules`.

### Task 8: Theme contrast and pack validation

**Files:** Create `src/lib/theme/types.ts`, `src/lib/theme/contrast.ts`, `src/lib/theme/schema.ts`, `src/lib/theme/contrast.test.ts`, `src/lib/theme/schema.test.ts`

**Interfaces:** Produces:
```ts
export interface ThemeColors { bg: string[] /* 1-3 gradient stops */; panel: string; text: string; textMuted: string; accent: string; accentText: string; ring: string; track: string }
export interface ThemePack { id: string; name: string; author?: string; version: string; themeApi: 1; view: { id: 'sun-list'; options?: Record<string, unknown> }; tokens: { light: ThemeColors; dark: ThemeColors; font: { body: string; display: string }; radius: { circle: string; panel: string }; motion: { rise: number; fill: number } }; assets?: { sun?: string; flame?: string } }
export interface ContrastIssue { pair: string; ratio: number; required: number }
export function contrastRatio(a: string, b: string): number // '#rrggbb', WCAG relative luminance
export function contrastIssues(c: ThemeColors): ContrastIssue[]
export function parseThemePack(text: string): { ok: true; pack: ThemePack } | { ok: false; errors: string[] }
```
`contrastIssues` checks, against every `bg` stop and `panel`: `text` ≥ 4.5, `textMuted` ≥ 4.5, `accent` ≥ 3, `ring` ≥ 3; plus `accentText` on `accent` ≥ 4.5 and `accent` on `track` ≥ 3. `parseThemePack` enforces: at most 200000 bytes, valid JSON, `themeApi === 1`, all required tokens present, every colour `^#[0-9a-fA-F]{6}$`, `view.id` is `sun-list`, and `contrastIssues` is empty for both `light` and `dark`; errors name the failing pair.

- [ ] **Step 1:** Tests: `contrastRatio('#000000','#ffffff')` is `21`; `contrastRatio('#777777','#ffffff')` is about `4.48` (below 4.5); `contrastIssues` is empty for a known-good palette and names `text on bg[1]` for a failing one; `parseThemePack` rejects: 200001-byte input, `'{'`, `themeApi: 2`, a missing `tokens.dark`, `'#fff'`, `'rgb(0,0,0)'`, an unknown `view.id`, a low-contrast pack (error text contains the pair name). It accepts a valid pack.
- [ ] **Step 2:** Run `npm test -- theme` → FAIL. Implement; run → PASS.
- [ ] **Step 3:** Commit `feat(web): theme pack validation and contrast checks`.

### Task 9: SVG sanitizer, theme registry, apply and built-in themes

**Files:** Create `src/lib/theme/sanitize.ts`, `src/lib/theme/registry.ts`, `src/lib/theme/apply.ts`, `src/lib/theme/builtin.ts`, `src/lib/theme/sanitize.test.ts`, `src/lib/theme/registry.test.ts`; Modify `index.html`

**Interfaces:** Consumes Task 8. Produces:
```ts
export function sanitizeSvg(svg: string): string | null // null when unsafe or not an <svg>
export const builtInThemes: ThemePack[] // ids 'dawn', 'high-contrast'
export function listThemes(storage: Storage): ThemePack[] // built-ins first
export function installTheme(storage: Storage, text: string): { ok: true; pack: ThemePack } | { ok: false; errors: string[] }
export function uninstallTheme(storage: Storage, id: string): void // built-ins cannot be removed
export function getActiveTheme(storage: Storage): ThemePack // falls back to Dawn
export function setActiveTheme(storage: Storage, id: string): void
export function themeVars(pack: ThemePack, scheme: 'light' | 'dark'): Record<string, string> // '--bg-0', '--panel', '--text', '--accent', …
export function applyTheme(root: HTMLElement, pack: ThemePack, scheme: 'light' | 'dark', storage: Storage): void // also stores the vars under 'streak.theme.vars'
```
Sanitizer allow-list: elements `svg g path circle ellipse rect line polyline polygon defs linearGradient radialGradient stop clipPath`; attributes limited to presentation and geometry (`d`, `cx`, `cy`, `r`, `x`, `y`, `width`, `height`, `points`, `fill`, `stroke`, `stroke-*`, `opacity`, `transform`, `viewBox`, `id`, `offset`, `stop-color`, `clip-path`, `gradientUnits`); reject any `on*` attribute, `href`/`xlink:href`, `url(` pointing outside `#id`, `<script>`, `<foreignObject>`, `<use>`, `<image>`, `<style>`. Storage keys: `streak.themes` (installed packs), `streak.theme.active`. Dawn light must pass `contrastIssues` (use a darker orange than the mockup, e.g. start from `#c2410c` and adjust until the tests pass).

- [ ] **Step 1:** Sanitizer tests: a clean sun SVG passes unchanged in meaning; each of `<script>`, `onload="x"`, `href="javascript:x"`, `<foreignObject>`, `<use>`, `<image>`, `fill="url(https://x)"`, and non-SVG text returns `null`.
- [ ] **Step 2:** Registry tests (in-memory storage): `getActiveTheme` returns Dawn when nothing set, when the active id was uninstalled, and when stored JSON is corrupt; `installTheme` stores a valid pack and lists it; installing an invalid pack returns errors and stores nothing; a pack whose `assets.sun` fails sanitizing is rejected; `uninstallTheme('dawn')` is a no-op; both built-ins satisfy `contrastIssues` for light and dark; `themeVars` includes `--accent` equal to `tokens.light.accent` for `'light'`.
- [ ] **Step 3:** Run `npm test -- theme` → FAIL. Implement the modules and the two built-in packs (Dawn with the mockup's structure; High contrast with ≥7:1 pairs).
- [ ] **Step 4:** In `index.html` add a tiny inline script before the app script that reads `streak.theme.vars` (a JSON map for the current scheme) and sets each as a CSS variable on `document.documentElement`, so the first paint has the right theme.
- [ ] **Step 5:** Run `npm test` → PASS. Commit `feat(web): theme registry, sanitizer and built-in themes`.

### Task 10: Reactive store, router, app shell, login and onboarding

**Files:** Create `src/lib/store.svelte.ts`, `src/lib/store.test.ts`, `src/lib/router.svelte.ts`, `src/lib/viewModel.ts`, `src/lib/viewModel.test.ts`, `src/routes/Login.svelte`, `src/routes/Home.svelte`, `src/lib/ui/Sheet.svelte`, `src/lib/ui/Welcome.svelte`; Modify `src/App.svelte`, `src/main.ts`, `src/app.css`

**Interfaces:** Consumes Tasks 2–9. Produces:
```ts
// viewModel.ts
export interface HabitVM { subject: Subject; state: HabitState; completion: number; amountLabel: string | null; canSpend(date: LocalDate): boolean /* wraps canSpendFire */ }
export interface ViewModel { today: LocalDate; habits: HabitVM[]; progress: number; headline: string }
export function buildViewModel(doc: StreakDoc, now: Date): ViewModel // live subjects ordered by sortOrder
// store.svelte.ts
export function createStore(storage: Storage, clock: () => Date): {
  readonly doc: StreakDoc; readonly now: Date; readonly loadError: LoadError | undefined; readonly vm: ViewModel
  dispatch(update: (doc: StreakDoc, now: Date) => StreakDoc): void // applies, saves, reactive
  tick(): void // re-reads the clock; also called at local midnight and on visibilitychange
}
// router.svelte.ts
export const router: { readonly path: '/login' | '/'; go(path: '/login' | '/'): void }
```
`amountLabel` is `"2.0 of 3 k"` style text: value formatted with unit and goal, or `null` for check habits. The router listens to `hashchange`; unknown hashes become `/`. First launch (no `mode` chosen yet, i.e. store has no subjects and `onboardingSeen` is false) routes to `/login`.

- [ ] **Step 1:** Write `viewModel.test.ts`: a doc with 2 habits (1 done) gives `progress 0.5` and headline `'One down.'`; deleted subjects are excluded; order follows `sortOrder`. Write `store.test.ts` using a fake clock: after `dispatch(toggleToday)` the storage contains the change; advancing the clock past local midnight and calling `tick()` changes `vm.today`, resets `todayDone`, and the headline; a corrupt storage sets `loadError` and does not delete the stored text.
- [ ] **Step 2:** Run → FAIL. Implement `viewModel.ts`, `store.svelte.ts` (Svelte 5 `$state`; schedule a `setTimeout` to the next local midnight and a `visibilitychange` listener that call `tick()`), and `router.svelte.ts`.
- [ ] **Step 3:** Build `Login.svelte` per spec: Dawn sky styling, Google/password/passkey controls rendered `disabled` with the note "Accounts coming soon", and an enabled "Use without login" button that sets the route to `/`. Add a component test: the disabled controls have the `disabled` attribute and "Use without login" navigates.
- [ ] **Step 4:** Build `Welcome.svelte` (PRD §7.5: add a habit, tap once a day, don't break the chain) as a `Sheet`; shown once when `onboardingSeen` is false, with a button that opens the add-habit sheet. Mount `App.svelte` choosing between `Login` and `Home` by `router.path`.
- [ ] **Step 5:** Run `npm test && npm run check` → PASS. Commit `feat(web): store, router, shell, login and onboarding`.

### Task 11: The sun-list view (phone layout) and one-tap check-in

**Files:** Create `src/views/sun-list/SunListView.svelte`, `SunHero.svelte`, `HabitRow.svelte`, `TapCircle.svelte`, `DayCircle.svelte`, `HistoryCalendar.svelte`, `src/lib/ui/Toast.svelte`, `src/views/sun-list/sunlist.test.ts`; Modify `src/routes/Home.svelte`, `src/app.css`

**Interfaces:** Consumes Task 10 `ViewModel`, store, Task 5 actions. Produces the view contract:
```ts
export interface ViewProps {
  vm: ViewModel
  actions: {
    toggleToday(id: string): void; openAmount(id: string): void; edit(id: string): void; legend(): void; undo(): void
    openHabit(id: string): void; spendFire(id: string, date: LocalDate): void; add(): void
  }
  openId: string | null
  toast: { text: string; canUndo: boolean } | null
}
```
`TapCircle` props: `{ kind: 'check' | 'quantity'; done: boolean; completion: number; label: string; onTap(): void }`; renders a `<button>` at least 48 px, a ring conic fill for quantity, a check mark when done, `aria-pressed`, `aria-label` (for example "Guitar practice, mark done"). `DayCircle` props: `{ status: DayStatus; intensity: number; label: string; onTap?(): void }`; shapes per the spec table (filled, ring+flame glyph, dashed, pale, fainter, blank for `before-start`), `aria-label` such as "Mon 7 Dec, done". `SunHero` props: `{ progress: number }`; sun rises by `progress`, spring animation, none under `prefers-reduced-motion`. `HistoryCalendar` props: `{ days(): …, weeksShown: number, onEarlier(): void }` showing whole Monday-start weeks (3 weeks, "Earlier" loads 1 more up to 20). Toast auto-dismisses after 5000 ms; Undo calls `undo()`; one open habit at a time, remembered in `localStorage` key `streak.openHabit`. With many habits the list scrolls and `SunHero` collapses to a slim bar once the list scrolls past it (an `IntersectionObserver` sets a `collapsed` class).

- [ ] **Step 1:** Write `sunlist.test.ts` with Testing Library: rendering a view model with 3 habits shows 3 buttons named by habit; clicking a check habit's circle calls `actions.toggleToday` once and shows the toast "Guitar practice done" with an Undo button; clicking Undo calls `actions.undo`; `TapCircle` has `aria-pressed="true"` when done and a min size of 48px via class; `DayCircle` labels match "Mon 7 Dec, done" / "…, covered by a fire"; `SunHero` sets a CSS variable `--rise` equal to the progress; a `before-start` day renders no pale circle.
- [ ] **Step 2:** Run `npm test -- sunlist` → FAIL. Implement components following `docs/design/dawn-v3-mockup.html` (phone card): sun hero, headline, open habit with `HistoryCalendar`, other habits as rows with the 14-day dot strip and streak number. Wire `Home.svelte` to the store: `toggleToday` dispatches the pure action and keeps the returned `UndoToken` for the toast.
- [ ] **Step 3:** Run `npm test && npm run check` → PASS. Commit `feat(web): sun-list phone view with one-tap check-in`.

### Task 12: Amount entry, habit sheets and fire flows

**Files:** Create `src/lib/ui/AmountSheet.svelte`, `src/lib/ui/HabitSheet.svelte`, `src/lib/ui/FireSheet.svelte`, `src/lib/ui/FireExplainer.svelte`, `src/lib/ui/Legend.svelte`, `src/lib/ui/sheets.test.ts`; Modify `HabitRow.svelte`, `DayCircle.svelte`, `Home.svelte`

**Interfaces:** Consumes Tasks 5, 10, 11. Produces components: `AmountSheet { habit: HabitVM; onSubmit(value: number): void; onClose(): void }` using `parseAmount` (shows "Enter a number from 0 to 1,000,000" on `null` and does not submit); `HabitSheet { mode: 'add' | 'edit'; habit?: HabitVM; onSave(input: {name; type; unit; goal}): void; onDelete?(): void; onMove?(direction: 'up' | 'down'): void }` (type is read-only in edit mode; delete asks for confirmation; edit mode shows "Move up" and "Move down" buttons that call `onMove`, wired to `moveSubject`; opened by a long-press or a "⋯" on a habit row); `FireSheet { date: LocalDate; onConfirm(): void }` with the copy "Cover this day with a fire?" and "Spending a fire can't be undone."; `FireExplainer` shown the first time a fire is earned (`fireExplainerSeen`), later earns show the toast "Fire earned"; `Legend` explains each circle state, opened by long-press on a day circle or a "?" in settings.

- [ ] **Step 1:** Write `sheets.test.ts`: `AmountSheet` submits `3000` for input `"3000"`, shows the error and does not submit for `""`, `"abc"`, `"-1"`, `"1e9"`; entering `0` submits `0`; `HabitSheet` in edit mode disables the type field; delete needs a second confirm click; "Move up" calls `onMove('up')`; `FireSheet` calls `onConfirm` only on the confirm button; the explainer is not shown when `fireExplainerSeen` is true.
- [ ] **Step 2:** Run → FAIL. Implement the components; hook them up: tapping the amount text opens `AmountSheet`; tapping an empty past `DayCircle` (status `missed` with `canSpendFire`) opens `FireSheet` then dispatches `spendFire`; earning a fire (fires increased after a toggle) shows the explainer once, else the toast; the `+` button opens `HabitSheet` in add mode.
- [ ] **Step 3:** Run `npm test && npm run check` → PASS. Commit `feat(web): amount entry, habit sheets and fire flows`.

### Task 13: Laptop layout and keyboard control

**Files:** Create `src/views/sun-list/HistoryGrid.svelte`, `src/views/sun-list/LaptopLayout.svelte`, `src/views/sun-list/keyboard.test.ts`; Modify `SunListView.svelte`, `app.css`

**Interfaces:** Consumes Task 11 `ViewProps`. Produces: `HistoryGrid { days(date: LocalDate): DayStatus; weeks: 20 }` (one column per whole Monday-start week, 20 weeks ending this week). From 900 px wide the view switches to two columns (media query): left sun, headline and all habit rows; right the selected habit with this week as large circles and the 20-week grid. Keyboard on the laptop layout: `ArrowDown`/`ArrowUp` move the selection, `Space` or `Enter` calls `actions.toggleToday` for the selected habit, `Tab` reaches every control, and key handling is ignored while a sheet or input has focus.

- [ ] **Step 1:** Tests: `HistoryGrid` renders 140 circles (20 × 7) and labels today "Wed 9 Dec, today"; with focus on the list, `ArrowDown` changes the selected habit and `Space` calls `toggleToday` with its id; `Space` does nothing while an `<input>` is focused.
- [ ] **Step 2:** Run → FAIL. Implement; use a `matchMedia('(min-width: 900px)')` listener so the choice is reactive in tests.
- [ ] **Step 3:** Run `npm test && npm run check` → PASS. Commit `feat(web): laptop layout and keyboard control`.

### Task 14: Settings, export/import UI, theme install UI, nudge banner

**Files:** Create `src/routes/Settings.svelte`, `src/lib/ui/ExportNudge.svelte`, `src/lib/ui/ThemeList.svelte`, `src/lib/ui/settings.test.ts`; Modify `src/lib/router.svelte.ts` (add `/settings`), `Home.svelte`

**Interfaces:** Consumes Tasks 7, 9, 10. Produces: a settings route with Export (downloads `exportDoc` as `exportFilename(now)` and dispatches `recordExport`), Import (file input → `parseImport` → preview from `previewMerge` → Confirm applies `mergeDocs`; any error shows a message and changes nothing), Themes (`ThemeList`: list, select, uninstall, "Install from file", "Install from URL" via `fetch`; errors from `installTheme` shown as a list), the "?" legend. `ExportNudge { onExport(); onDismiss() }` shown when `shouldShowNudge`.

- [ ] **Step 1:** Tests: importing invalid text shows the error and leaves the doc unchanged; a valid import shows counts from `previewMerge` and applies only after Confirm; installing a low-contrast pack shows the failing pair and the theme list is unchanged; selecting an installed theme calls `setActiveTheme` and sets `--accent` on the root; the nudge shows when `shouldShowNudge` is true and Dismiss dispatches `dismissNudge`; a failed `fetch` for the URL shows "Could not download the theme".
- [ ] **Step 2:** Run → FAIL. Implement.
- [ ] **Step 3:** Run `npm test && npm run check` → PASS. Commit `feat(web): settings, import/export and theme install`.

### Task 15: PWA

**Files:** Modify `package.json`, `vite.config.ts`, `index.html`; Create `public/icon.svg`, `pwa-assets.config.ts`, `src/lib/ui/UpdatePrompt.svelte`

**Interfaces:** Produces: an installable PWA with a service worker that precaches the build, `registerType: 'prompt'`, manifest `{ name: 'Streak', short_name: 'Streak', display: 'standalone', start_url: '/', scope: '/', theme_color, background_color }`, icons 192, 512 and maskable generated from `public/icon.svg` (the sun on the horizon). `UpdatePrompt` shows "New version available" with a Reload button when `onNeedRefresh` fires.

- [ ] **Step 1:** Add `vite-plugin-pwa` and `@vite-pwa/assets-generator` (dev); configure the plugin in `vite.config.ts`; add `<meta name="theme-color">` and `apple-touch-icon` to `index.html`. Create `public/icon.svg`; run the assets generator to produce the PNG icons into `public/`.
- [ ] **Step 2:** Add `UpdatePrompt.svelte` using `virtual:pwa-register`'s `registerSW({ onNeedRefresh })`; mount it in `App.svelte`. Add a component test mocking `virtual:pwa-register` that the prompt appears after `onNeedRefresh` and Reload calls the returned update function.
- [ ] **Step 3:** Run `npm run build`; expected: `dist/` contains `manifest.webmanifest`, `sw.js`, and the icon files. Run `npm test && npm run check` → PASS.
- [ ] **Step 4:** Commit `feat(web): installable PWA with update prompt`.

### Task 16: GitHub Pages deploy and documentation

**Files:** Create `.github/workflows/pages.yml`, `src/web/public/CNAME`; Modify `.github/workflows/deploy.yml`, `CLAUDE.md`, `docs/ADR.md`, `docs/PRD.md`

**Interfaces:** Produces the live pipeline described in the spec.

- [ ] **Step 1:** `public/CNAME` contains exactly `habit.datmai.net`. Create `.github/workflows/pages.yml`: trigger `push` to `master` (and `workflow_dispatch`); permissions `contents: read`, `pages: write`, `id-token: write`; concurrency group `pages`; a build job (checkout, setup-node 22 with npm cache, `npm ci`, `npm run check`, `npm test`, `npm run build`, `actions/upload-pages-artifact` with `path: src/web/dist`) and a deploy job using `actions/deploy-pages`, `environment: github-pages`.
- [ ] **Step 2:** In `.github/workflows/deploy.yml` change the trigger from `push` to `workflow_dispatch` only, keeping the rest and updating the header comment to say it is disabled until phase 2.
- [ ] **Step 3:** Docs: add ADR-0013 (UI on Pages at `habit.datmai.net`, API at `api.datmai.net`, cookie auth, same-site CORS with credentials for one origin, custom-header or anti-forgery check on writes, versioned sync payload, passkey origin spike) and ADR-0014 (themes are data packs behind `themeApi`, no third-party code, install-time contrast and SVG checks); add one-line "amended by ADR-0013" notes to ADR-0001, ADR-0005, ADR-0009; add a "Phases" note to the PRD; update `CLAUDE.md` (UI deploys from Pages, `npm test`, web layout under `src/web/src/lib/domain`, `lib/theme`, `views/sun-list`).
- [ ] **Step 4:** Validate the YAML (`python3 -c "import yaml,sys; [yaml.safe_load(open(f)) for f in sys.argv[1:]]" .github/workflows/pages.yml .github/workflows/deploy.yml .github/workflows/ci.yml` prints nothing).
- [ ] **Step 5:** Commit `ci: deploy the web app to GitHub Pages; docs for ADR-0013/0014`. Manual steps for the owner (not automated): add the DNS `CNAME` record `habit` → `maiqd.github.io`, set Pages source to "GitHub Actions", enable "Enforce HTTPS".

### Task 17: Verification pass

**Files:** Create `docs/design/phase-1-verification.md` (checklist and results)

- [ ] **Step 1:** Run `npm run check && npm test && npm run build` from `src/web/` → all pass, no warnings treated as errors.
- [ ] **Step 2:** Serve the build with `npm run preview` (in tmux if the hook requires it) and take screenshots at 430×932 and 1440×900 (Playwright). Compare against `docs/design/dawn-v3-mockup.html`: sun hero, circle states, one-tap fill and toast, laptop two-column layout. Record any difference in the checklist file.
- [ ] **Step 3:** Accessibility spot checks recorded in the checklist: keyboard-only add, check in, undo; Tab order; screen-reader labels on circles; reduced-motion on (sun does not animate); dark scheme on; High contrast theme selected.
- [ ] **Step 4:** Manual device checklist (to be done by the owner after the first Pages deploy): install on iOS Safari and Android Chrome from `https://habit.datmai.net`, go offline, add and log habits, export, clear site data, import, install a theme from a file.
- [ ] **Step 5:** Commit `docs: phase 1 verification checklist`.
