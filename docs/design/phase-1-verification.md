# Phase 1 verification checklist

## 1. Step 1 results (run from src/web, base 14da4a6)

- `npm run check`: 208 files, 0 errors, 0 warnings, 0 files with problems.
- `npm test`: 20 test files passed (20), 268 tests passed (268). Matches the baseline.
- `npm run build`: built in 174 ms, 176 modules, PWA v2.0.0 generateSW, precache 11 entries (116.22 KiB).
  - dist: `index.html`, `manifest.webmanifest`, `sw.js`, `workbox-2fbc6a65.js`, `CNAME`, `favicon.ico`, `favicon.svg`, `icon.svg`, `apple-touch-icon-180x180.png`, `maskable-icon-512x512.png`, `pwa-64x64.png`, `pwa-192x192.png`, `pwa-512x512.png`.
  - dist/assets: `index-CzCzWO4_.js` (96.04 kB), `index-rl546XVj.css` (16.24 kB), `workbox-window.prod.es5-Bd17z0YL.js` (5.65 kB).

## 2. Step 2: screenshots at 430x932 and 1440x900 against docs/design/dawn-v3-mockup.html

Served with `npm run preview -- --port 4173 --strictPort` in tmux session `streak-preview`. Screenshots are in `.superpowers/sdd/2026-12-09-phase-1-frontend-only/screenshots/` (git-ignored). The mockup was served from dist for the comparison (Playwright blocks `file:`) and removed afterwards. App data was seeded through localStorage: two check habits with a missed day (2 Dec), a fire-covered day (3 Dec) and today.

- [x] Sun hero. PASS (behaviour), differences recorded. Evidence: `app-430-seeded.png` (0 of 2 done, sun below the horizon, "Let's begin."), `app-430-onedown-toast.png` (1 of 2 done, half-risen sun, "One down."). Differences from `mockup-430-c.png`: the sun is a flat accent-colour disc with a 2 px horizon line, where the mockup has a gradient sun, a pale arc and tick rays; the sun rises 0 to full by completion fraction as designed. Not changed.
- [x] Circle states. PASS, differences recorded. Evidence: `app-430-seeded.png`. Done (filled), missed (beige track), fire (ring with flame glyph), today (dashed ring) and upcoming (faint) are all present and distinct. Differences: the mockup has weekday letters (M T W T F S S) above the calendar and the app has none; the mockup's accent is #ff7a45 and the app's light accent is #c2410c (darker, chosen for contrast; dark scheme uses #ff7a45); banked fires show as triangles, where the mockup shows flame emoji next to the name; the day circles are 32 px in the calendar (48 px hit area), the mockup says 28 px.
- [x] One-tap fill and toast. PASS. Evidence: `app-430-toast.png`, `app-430-onedown-toast.png`. One tap on the row circle fills it, the streak goes 7 to 8, the sun rises, and a toast "Read done" with an Undo button appears at the bottom. Difference: the mockup toast has a leading check mark and the app's does not.
- [x] Laptop two-column layout at 1440x900. PASS, differences recorded. Evidence: `app-1440.png`, `mockup-1440.png`. Left column holds the sun, headline and habit list; right panel holds the open habit's name, this week's seven circles and the 20-week grid. Differences: the mockup shows weekday labels and a "Last 20 weeks" caption; the app has neither. The 20-week grid scrolls inside the panel and its scrollbar sits close to the bottom row of dots. The export nudge banner renders centred above both columns (the mockup has none).

## 3. Step 3: accessibility

- [x] Keyboard-only: add a habit, check in, undo. PASS. Tab to "Add a habit", Enter opens the dialog; focus lands on the dialog container, one more Tab reaches Name (concern: Name is not auto-focused); typing "Read" and Enter saves. Tab, Tab to "Read, mark done", Enter marks it done and shows the toast `role="status"` "Read done". Tabbing on reaches the toast's Undo button; Enter reverts it (button label returned to "Read, mark done").
- [x] Tab order is logical. PASS. Order: Add a habit, Read mark done, Read (expand), Read edit, Earlier, Settings link (then the toast Undo after Earlier while visible); it wraps to the browser chrome.
- [x] Screen-reader labels on circles. PASS. Accessibility labels read: "Read, mark done" / "mark not done"; calendar days "Thu 10 Dec, today, not done yet", "Mon 23 Nov, before this habit started", "done", "missed, cover with a fire", "covered by a fire", "upcoming"; strip "Last 14 days: 12 done"; fires "3 fires banked" (role img). Minor: the streak number `<span aria-label="Streak 8">` has no role, so some screen readers ignore the label.
- [x] Reduced motion on: the sun does not animate. PASS. The sun moves by a CSS transition (no keyframe animation: `animation-name: none`). Reduced motion off: `.sun` transition `transform 0.7s`, `.sun-hero` `height 0.2s`. Reduced motion on (emulated `reduce`): both become `all 1e-05s` (the global override), so the sun jumps without motion.
- [x] Dark scheme on. PASS. With `prefers-color-scheme: dark` the variables switch to the dark set (bg #0e0b09, panel #241b15, text #f5ece4, accent #ff7a45). Evidence: the computed variables above and `app-430-dark.png` (the screenshot was saved but only the variables were inspected).
- [x] High contrast theme selected. PASS. Settings, Themes, "High contrast", Use: it shows "Active" and the variables become light #ffffff/#000000 text, accent #a32e00, ring #000000; dark #000000/#ffffff text, accent #ffb000. Evidence: `settings-430-hc-dark.png`, `app-430-hc-dark.png`, `app-430-hc-light.png`.

## 4. Deferred browser checks from earlier tasks

- [x] Tap targets. PASS. At 430 px: row circles 48x48; Add 44x44; row name 200x44; edit 44x44; Earlier 374x44; Export now 119x44; Dismiss 93x44; Settings 430x44. Calendar day circles are 32 px visible with a 48x48 hit area (hits at 23 px from centre, `elementFromPoint`). At 1440 px: week circles 48x48; 20-week grid circles 32 px with a 44x44 hit area (hits at 21 px, misses at 23 px).
- [x] Contrast 4.5:1 for text and 3:1 for circles and rings, light and dark. PASS. Computed colours from the page, ratios from `contrastRatio` in `src/web/src/lib/theme/contrast.ts` (scratch script). Minimum across backgrounds and panel: light text 11.42, muted 5.40, accent/ring 3.78 (on panel 5.18), accentText on accent 5.18, accent on track 4.15; dark text 14.49, muted 8.79, accent/ring 6.54, accentText 7.28, accent on track 5.14; High contrast light text 21.00, muted 16.48, accent 7.12; High contrast dark text 19.80, muted 15.86, accent 10.81.
- [x] Layouts at 900 px and 1200 px with no page-level horizontal scrollbar. PASS. 900: scrollWidth 900 = clientWidth 900; 1200: 1200 = 1200 (also 905, 911, 912 and 430: equal). The 20-week grid scrolls in its own panel.
- [x] The `.week` row overhang at 900 to 911 px. FAIL, fixed. Before: at 900 px the last week cell's right edge was 896 against the panel's right edge 884 (12 px overhang; 905 px: 896 vs 889; 911 px: 896 vs 895; none from 912 px). After the two guards (`minmax(0, 1fr)` on `.week`, `overflow-wrap: anywhere` on the h2): cell and circle right edges 862.6 (900), 867.2 (905), 872.8 (911), 873.7 (912), all inside the panel and inside the 24 px padding.
- [x] Long unbreakable habit names. FAIL, fixed. With a 40-character name ("Abcdefghijklmnopqrstuvwxyz0123456789ABCD"). Before: page scrollWidth 457 against 430 at 430 px; 1195 against 900 at 900 px (h2 683 wide in a 348 px panel); at 1200 px the h2 overflowed its panel (683 against 648). The row name button overflowed (369 against 201). After adding `overflow-wrap: anywhere` to the row name button and the panel h2: scrollWidth equals clientWidth at 430, 900 and 1200; no element overflows (name 201>201, h2 348>348 at 900).
- [x] The history grid's 44 px tap targets. PASS. See the tap targets item (44x44 hit area in the grid, 48x48 in the mobile calendar).
- [ ] iOS Safari focus. NOT TESTED. Needs a physical iOS device (owner).
- [ ] Android long-press context menu. NOT TESTED. Needs a physical Android device (owner).
- [x] IntersectionObserver collapse. PASS. At 430x500 with the calendar open: scrollY 0 hero 140 px, not collapsed; scrollY 500 (max) `.collapsed`, hero 40 px; back at 0, expanded again. (A scroll to 400 did not collapse because the zero-height sentinel was still in the viewport behind the sticky hero; it collapses only when it passes the top.)
- [x] The sun animation. PASS. Reduced motion off: `transform 0.7s` transition on the sun, `height 0.2s` on the hero, no keyframe animation (`document.getAnimations()` 0 at rest). On: `all 1e-05s`. See Step 3.

## 4b. Code changes made during Part B

- `src/web/src/views/sun-list/LaptopLayout.svelte`: `.week` columns `repeat(7, minmax(0, 1fr))`; `overflow-wrap: anywhere` on the h2.
- `src/web/src/views/sun-list/HabitRow.svelte`: `overflow-wrap: anywhere` on `.name` (found by the long-name measurement).
- After the change: `npm run check` 0 errors 0 warnings (208 files), `npm test` 268 passed, `npm run build` ok. CSS only, so no new test.

## 5. Deferred code notes (record only; each verified against the file)

- HistoryGrid's scroll effect (`src/web/src/views/sun-list/HistoryGrid.svelte`) reads only `scroller`, so it does not re-run when `today` changes at midnight.
- `createObjectURL` in `src/web/src/lib/exportDownload.ts` is not guarded, so a throw is uncaught.
- The import file read (`f.text()` in `src/web/src/routes/Settings.svelte`) is not size-capped. It is a local file and `parseImport` rejects bad input.
- ThemeList's file input (`src/web/src/lib/ui/ThemeList.svelte`) is not disabled while `loadError` is set. The Settings import input is disabled.

## 6. Step 4: owner device checklist (Owner, after the first Pages deploy)

- [ ] Install on iOS Safari and Android Chrome from `https://habit.datmai.net`.
- [ ] Go offline.
- [ ] Add and log habits.
- [ ] Export.
- [ ] Clear site data.
- [ ] Import.
- [ ] Install a theme from a file.
