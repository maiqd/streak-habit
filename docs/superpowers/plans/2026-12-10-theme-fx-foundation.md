# Theme fx foundation (step 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Theme packs can carry `flame2`/`risk` colours and `fx` animation names; the app applies them; five new built-in palettes ship; existing themes look and behave as today.

**Architecture:** Additive, optional fields on the existing `themeApi: 1` pack. `themeVars` emits two new CSS variables, `applyTheme` sets `data-flame` / `data-tap` on the root, and `Flame.svelte` / `TapCircle.svelte` pick their animation from those attributes in CSS. Animation names are fixed enums validated in `parseThemePack`; a pack never supplies CSS.

**Tech Stack:** Svelte 5, TypeScript, vitest + testing-library (jsdom). Commands run from `src/web`: `npm test`, `npm run check`.

**Spec:** `docs/superpowers/specs/2026-12-10-theme-fx-layouts-design.md` (step 1). Visual reference: `docs/design/streak-fire-mockup.html`.

## Global Constraints

- `themeApi` stays `1`; `parseThemePack` must keep accepting every pack valid today.
- `fx.flame` is one of `flicker|sway|sparks|pulse|hue`; `fx.tap` is one of `pop|burst|stamp|confetti|rays|flip`. Defaults `flicker` / `pop`. Any other value is a validation error.
- `flame2` and `risk` are `#rrggbb` when present. Defaults: `flame2` = accent mixed 60% with white, `risk` = accent.
- `risk` must be >= 3:1 on every bg stop and on `panel` (same threshold as `accent`) wherever it is defined. `flame2` is decorative and unchecked.
- Every new animation lives inside `@media (prefers-reduced-motion: no-preference)`.
- Existing built-ins Dawn, High contrast, Sunrise keep their current colours and keep ids and order (tests rely on `builtInThemes[1]` being High contrast). New built-ins are appended after them, in this order: `neon`, `matcha`, `aurora`, `bubblegum`, `ink`.
- No font loading is added (the app loads none today); new packs use font stacks with system fallbacks.
- Contrast: Dawn light and Sunrise (both schemes) stay exempt as today. New packs are NOT exempt: if `contrastIssues` reports a pair, nudge that token's lightness, keeping its hue.

## Review Focus

- Old pack with no `fx`/`flame2`/`risk` installs and applies exactly as before (defaults, no `undefined` in CSS vars).
- `fx: { flame: 'x; background:url(...)' }` or a non-string value is rejected, never reaches `dataset`.
- Switching from a themed pack back to one without `fx` clears the old `data-flame`/`data-tap` (no stale animation).
- Already-completed habits do not fire tap particles on page load; only a fresh tap does.
- `risk` that is invisible on a panel is rejected with a named pair.

---

### Task 1: Types, enums, schema and contrast

**Files:**
- Modify: `src/web/src/lib/theme/types.ts`, `src/web/src/lib/theme/schema.ts`, `src/web/src/lib/theme/contrast.ts`
- Test: `src/web/src/lib/theme/schema.test.ts`, `src/web/src/lib/theme/contrast.test.ts`

**Interfaces:**
- Produces (types.ts): `export const FLAMES = ['flicker','sway','sparks','pulse','hue'] as const`; `export const TAPS = ['pop','burst','stamp','confetti','rays','flip'] as const`; `export type Flame = (typeof FLAMES)[number]`; `export type Tap = (typeof TAPS)[number]`; `ThemeColors` gains `flame2?: string; risk?: string`; `ThemePack` gains `fx?: { flame?: Flame; tap?: Tap }`.

- [ ] **Step 1: Write failing tests** in `schema.test.ts` (reuse `pack()`/`parse`/`errs`):
  - `accepts fx, flame2 and risk` (`fx: {flame:'sparks', tap:'confetti'}`, `tokens.light.risk='#b91c1c'`, `tokens.dark.flame2='#fde68a'`, with `risk` passing contrast on the good palettes) → `ok`.
  - `still accepts a pack with none of them` (existing `pack()`).
  - `rejects an unknown flame` (`'inferno'`), `rejects a non-string tap` (`5`), `rejects a flame containing CSS` (`'pop; x'`); each errors mention `fx.`.
  - `rejects a malformed risk colour` (`'red'`) naming `tokens.light.risk`.
  - `rejects a risk with low contrast and names the pair` (`light.risk = '#f5f5f5'`) → errors match `/risk on bg\[0\]/`.
  In `contrast.test.ts`: `contrastIssues` returns no `risk` pair when `risk` is undefined; returns `risk on panel` (required 3) when `risk` equals the panel colour.
- [ ] **Step 2: Run** `npm test -- schema contrast` (from `src/web`); expect the new tests FAIL.
- [ ] **Step 3: Implement.** types.ts as in Interfaces. schema.ts: in `colorErrors`, for optional keys `flame2` and `risk` add the `#rrggbb` check only when the key is present (message `tokens.${name}.${k} must be #rrggbb`); after the existing checks validate `p.fx` when defined: must be an object, `flame` in `FLAMES`, `tap` in `TAPS`, message `fx.flame must be one of ...` / `fx.tap must be one of ...`. contrast.ts: in `contrastIssues`, when `c.risk` is defined, add `check('risk', bg, \`risk on ${name}\`, 3)` inside the existing loop over `bgs` (the `check` helper indexes `c` by key, so no signature change).
- [ ] **Step 4: Run** `npm test -- schema contrast`; all PASS, and `npm run check` clean.
- [ ] **Step 5: Commit** `feat(web): theme pack flame2, risk and fx fields`

### Task 2: Emit variables and attributes

**Files:**
- Modify: `src/web/src/lib/theme/apply.ts`
- Test: `src/web/src/lib/theme/apply.test.ts` (create)

**Interfaces:**
- Consumes: Task 1 types.
- Produces: `themeVars` additionally returns `--flame-2` and `--risk` (always set; defaults per Global Constraints). `applyTheme(root, pack, scheme, storage)` sets `root.dataset.flame = pack.fx?.flame ?? 'flicker'` and `root.dataset.tap = pack.fx?.tap ?? 'pop'` every call. The persisted `streak.theme.vars` JSON includes the two new variables (the pre-paint script replays the whole map, so no `index.html` change).

- [ ] **Step 1: Write failing tests** (`apply.test.ts`, jsdom, a fake `Storage` such as `localStorage`):
  - `themeVars` for a pack without the new fields: `--risk` equals that scheme's `accent`; `--flame-2` equals `color-mix(in srgb, <accent> 60%, white)`; no value is `'undefined'`.
  - `themeVars` for a pack with `flame2`/`risk` returns them verbatim.
  - `applyTheme` with `fx: {flame:'sparks', tap:'rays'}` sets `root.dataset.flame === 'sparks'` and `.tap === 'rays'`; a following `applyTheme` with a pack lacking `fx` resets them to `flicker` / `pop`.
  - stored `streak.theme.vars` contains `--risk` in both `light` and `dark` maps.
- [ ] **Step 2: Run** `npm test -- apply`; expect FAIL.
- [ ] **Step 3: Implement** in `apply.ts` as described.
- [ ] **Step 4: Run** `npm test -- apply` PASS; `npm test` (whole suite) still green.
- [ ] **Step 5: Commit** `feat(web): apply flame2, risk and fx from the active theme`

### Task 3: Flame and tap animations

**Files:**
- Modify: `src/web/src/views/sun-list/Flame.svelte`, `src/web/src/views/sun-list/TapCircle.svelte`
- Test: `src/web/src/views/sun-list/TapCircle.test.ts` (create)

**Interfaces:**
- Consumes: root attributes `data-flame` / `data-tap` and variables `--flame-2`, `--risk`, `--accent`, `--text`, `--ring` from Task 2.
- Produces: `TapCircle` props unchanged. Internally it keeps `let fired = $state(false)`, set to `true` in its click handler when the circle is not yet `done` (before calling `onTap`), and renders `{#if done && fired}` 18 `<i class="p">` particle elements with inline `--x`, `--y`, `--rot`, `--i` custom properties (angle `k/18*2π`, radius `34 + (k % 3) * 14` px, rotation `(k*97) % 360` deg). The button gets `class:fired`.

- [ ] **Step 1: Write failing tests** (`TapCircle.test.ts`, testing-library):
  - `renders no particles for a circle that is already done on mount`.
  - `clicking an undone circle renders 18 particles once done flips true` (render with `done=false`, click, `rerender` with `done=true`; expect 18 `.p` elements and `onTap` called once).
  - `clicking a done circle does not add particles` .
- [ ] **Step 2: Run** `npm test -- TapCircle`; expect FAIL.
- [ ] **Step 3: Implement.**
  - `TapCircle.svelte`: the `fired`/particles change above. CSS, all in `@media (prefers-reduced-motion: no-preference)` except base particle styles: `.p` absolutely positioned at the centre, 6px, `background: var(--flame-2)`, `pointer-events:none`, hidden by default (`display:none`). Selectors keyed off the root attribute via `:global([data-tap='x']) .tap.fired.done`:
    - `burst`: show `.p:nth-child(-n+8)`, animate `translate(var(--x), var(--y)) scale(.3)` + fade over 700ms; the existing `tapPop` stays.
    - `confetti`: show all 18, 5x9px rectangles, colours cycle through `--accent`, `--flame-2`, `--text`, `--ring` by `--i`, animation adds 46px of fall and `rotate(var(--rot))` over 950ms.
    - `rays`: `::before` conic-gradient of `--flame-2` rays behind the circle (`z-index:-1`), scale .5→1.5 and fade, 700ms.
    - `stamp`: replace `tapPop` with scale 2→.92→1 plus a small rotation, 380ms.
    - `flip`: replace `tapPop` with `perspective(300px) rotateY(-180deg) scale(.7)` → none, 550ms.
    - `pop` (default) keeps today's `tapPop` and gets no changes. The existing check-draw animation is kept for all.
  - `Flame.svelte`: add three decorative `<circle class="spark">` elements (hidden unless sparks) and `:global([data-flame='x']) .flame.lit` rules: `flicker` = current animation (unchanged default); `sway` skewX ±5° over 4.2s; `sparks` = faster flicker (1.1s) and sparks drifting up 120 units (stagger 0, .7s, 1.4s); `pulse` = heartbeat keyframes (scale 1→1.14→1.03→1.08→1, 1s); `hue` = flicker plus a 5s `filter: hue-rotate` loop. Under reduced motion the flame has no animation (unlit/lit state still reads by fill vs outline). Spark circles use `fill: var(--flame-2)` and `overflow: visible` on the svg.
- [ ] **Step 4: Run** `npm test` and `npm run check`; all green.
- [ ] **Step 5: Manual check.** `npm run dev` in `src/web`; in DevTools run `document.documentElement.dataset.tap='confetti'` (then each other value) and tap an undone habit; confirm each effect plays once, nothing plays on reload for done habits, and with the OS reduced-motion setting on there is no motion. Do the same for `data-flame`.
- [ ] **Step 6: Commit** `feat(web): flame and tap animation styles driven by theme fx`

### Task 4: Built-in packs

**Files:**
- Modify: `src/web/src/lib/theme/builtin.ts`
- Test: `src/web/src/lib/theme/registry.test.ts`

**Interfaces:**
- Consumes: Task 1 types.
- Produces: `builtInThemes` = `[dawn, high-contrast, sunrise, neon, matcha, aurora, bubblegum, ink]`.

- [ ] **Step 1: Update the tests first** in `registry.test.ts`: every expectation of the id list (`['dawn','high-contrast','sunrise']`, lines ~24, 36, 41, 64) becomes the eight-id list above (the installed-pack case appends `'mine'`). Replace the contrast test with: for each built-in and each scheme, skip only `dawn` light and `sunrise` (existing exemption), else `contrastIssues(...)` is `[]`. Add `every built-in passes parseThemePack` (stringify each pack and parse; exempt packs may be skipped from the contrast clause only if parse fails solely on contrast, so simplest: assert for non-exempt ids that `parseThemePack(JSON.stringify(p)).ok` is true). Add `new built-ins declare fx` (neon: hue/rays, matcha: sway/flip, aurora: pulse/confetti, bubblegum: sparks/confetti, ink: flicker/stamp).
- [ ] **Step 2: Run** `npm test -- registry`; expect FAIL.
- [ ] **Step 3: Implement** in `builtin.ts`.
  - Existing three: add `flame2: '#ffd36b'` and `risk` (Dawn light/Sunrise both `#b8431a`; Dawn dark `#ff8f6b`; High contrast light `#0b3d91`, dark `#7fb3ff`; High contrast `flame2` light `#ffb000`, dark `#ffb000`). No `fx` (defaults). Colours otherwise untouched.
  - New packs, each with `view` (`sun-list`), `themeApi: 1`, same `radius`/`motion` as the existing, light and dark identical (single-scheme palettes, as Sunrise does today). Start values from the mockup (`docs/design/streak-fire-mockup.html`, `T` object: `neon`, `matcha`, `aurora`, `bubblegum`, `ink`), mapping `bg-0..2` to `bg`, `text-muted` to `textMuted`, `accent-text` to `accentText`, `flame-2` to `flame2`, plus its `fx`. Font stacks: `'<display font>', Georgia, serif` display (Neon: `'Syne', system-ui, sans-serif`; Unbounded and Shrikhand likewise with system-ui fallbacks) and `system-ui, sans-serif` body.
  - Run the contrast test; for any failing pair nudge the named token's lightness (keep hue) until `contrastIssues` and `risk` checks are empty. Expect to adjust at least Bubblegum's `accent`/`accentText` and probably `risk` values. Do not weaken thresholds or exempt a new pack.
- [ ] **Step 4: Run** `npm test` and `npm run check`; all green.
- [ ] **Step 5: Commit** `feat(web): add Neon, Matcha, Aurora, Bubblegum and Ink themes`

### Task 5: End-to-end check

**Files:** none expected (fix-ups only).

- [ ] **Step 1: Run** `npm run check && npm test && npm run build` in `src/web`; all succeed.
- [ ] **Step 2: Manual.** `npm run dev`; Settings → themes: all eight listed; select each, confirm colours, the flame style and the tap effect match the mockup, and the status-bar colour follows (`meta[name=theme-color]`). Select Sunrise and confirm the screen is identical to before this work (flicker flame, pop tap). Install a pack JSON lacking `fx` and one with `fx.flame:'bogus'`; the first applies with defaults, the second shows an error.
- [ ] **Step 3: Commit** any fix-ups; otherwise nothing to commit.

---

## Self-review notes

- Spec coverage: schema fields (Task 1), `themeVars`/`applyTheme` (Task 2), animations + reduced motion (Task 3), built-ins incl. contrast rule and fonts decision (Task 4), tests (each task). Fonts: spec left self-host vs CDN to the builder; decided here to add no font loading, since the app loads none today. Layouts, appearance sheet, daily mix are steps 2 and 3, intentionally absent.
- Types: `Flame`, `Tap`, `FLAMES`, `TAPS` defined in Task 1 and used by name in Tasks 2 to 4.
