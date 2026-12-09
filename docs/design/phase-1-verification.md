# Phase 1 verification checklist

## 1. Step 1 results (run from src/web, base 14da4a6)

- `npm run check`: 208 files, 0 errors, 0 warnings, 0 files with problems.
- `npm test`: 20 test files passed (20), 268 tests passed (268). Matches the baseline.
- `npm run build`: built in 174 ms, 176 modules, PWA v2.0.0 generateSW, precache 11 entries (116.22 KiB).
  - dist: `index.html`, `manifest.webmanifest`, `sw.js`, `workbox-2fbc6a65.js`, `CNAME`, `favicon.ico`, `favicon.svg`, `icon.svg`, `apple-touch-icon-180x180.png`, `maskable-icon-512x512.png`, `pwa-64x64.png`, `pwa-192x192.png`, `pwa-512x512.png`.
  - dist/assets: `index-CzCzWO4_.js` (96.04 kB), `index-rl546XVj.css` (16.24 kB), `workbox-window.prod.es5-Bd17z0YL.js` (5.65 kB).

## 2. Step 2: screenshots at 430x932 and 1440x900 against docs/design/dawn-v3-mockup.html (PENDING)

tmux is not installed; the harness requires dev servers to run in tmux, so the preview server cannot run yet.

- [ ] Sun hero matches the mockup. PENDING
- [ ] Circle states match the mockup. PENDING
- [ ] One-tap fill and toast match the mockup. PENDING
- [ ] Laptop two-column layout matches the mockup. PENDING

## 3. Step 3: accessibility (PENDING)

- [ ] Keyboard-only: add a habit, check in, undo. PENDING
- [ ] Tab order is logical. PENDING
- [ ] Screen-reader labels on circles. PENDING
- [ ] Reduced motion on: the sun does not animate. PENDING
- [ ] Dark scheme on. PENDING
- [ ] High contrast theme selected. PENDING

## 4. Deferred browser checks from earlier tasks (all PENDING)

- [ ] Tap targets are 44 px (circle 48 px). PENDING
- [ ] Contrast 4.5:1 for text and 3:1 for circles and rings, light and dark. PENDING
- [ ] Layouts at 900 px and 1200 px with no page-level horizontal scrollbar. PENDING
- [ ] The `.week` row overhangs its panel by up to 12 px at 900 to 911 px. PENDING. Suggested guards, apply only if the check confirms the overhang: `.week { grid-template-columns: repeat(7, minmax(0, 1fr)) }` and `overflow-wrap: anywhere` on the h2.
- [ ] Long unbreakable habit names. PENDING
- [ ] The history grid's 44 px tap targets. PENDING
- [ ] iOS Safari focus. PENDING
- [ ] Android long-press context menu. PENDING
- [ ] IntersectionObserver collapse. PENDING
- [ ] The sun animation. PENDING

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
