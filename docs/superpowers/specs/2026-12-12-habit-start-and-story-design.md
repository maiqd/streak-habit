# Habit start and habit story: design

Status: approach 2 approved in brainstorming (full-screen start + history-first story sheet). No implementation until the implementation plan is written.

## Intent

Add and edit habit feel like the same boring form. Creating a habit should feel like starting a streak. Managing one should feel like opening that habit’s story, not filling twin fields. The rest of the app already has tap circles, flames, and history; these two surfaces should match that energy without new tracking rules.

## Goals / non-goals / anti-goals

- Goals: a full-screen **Start a habit** ritual; a history-first **Habit story** sheet for edit; list entrance after create; today left unmarked until the user logs; keep existing domain fields and semantics.
- Non-goals: habit icons/colors/mood marks; templates or coaching; auto-logging today on create; changing fire, streak, or goal-history rules; replacing the expanded-row calendar.
- Anti-goals: collapsing Add and Edit back into one mode-toggled form; turning Start into a multi-step wizard; logging or spending fires from the story sheet.

## Approaches (decided)

- **2 (chosen):** full-screen start takeover + light history-first detail sheet.
- 1: ritual bottom sheet + story bottom sheet. Rejected: weaker “beginning” moment than the user wanted.
- 3: one shared HabitSheet with mode sections. Rejected: too easy to stay a boring dual-mode form.

## Decisions from brainstorming

- What felt boring: creation is flat, not “starting a streak.”
- Create finish: name + **Start**; habit enters the list with a short entrance; today stays empty.
- Scope: split Add and Edit into different jobs.
- Edit job: history-first (streak, best, recent strip); rename / goal / delete secondary.
- Add shape: one screen — big Check vs Amount choice, name as headline, amount fields only when needed, then Start.

## Architecture

Two surfaces, two jobs:

| Surface | Shell | Opens from | Job |
|---|---|---|---|
| Start a habit | Full-screen modal over Home | `+`, Welcome “Add a habit” | Create a subject |
| Habit story | Existing bottom `Sheet` | `⋯`, long-press on name | Read the habit’s story; adjust settings |

Shared rules stay: name + type (`check` \| `quantity`); quantity may have unit and optional daily goal; type locked after create; goal changes apply from today forward; delete is soft-delete with confirm; reorder via move up/down; no new subject fields.

Components (intended split):

- Replace today’s dual-mode `HabitSheet` with `StartHabit` (full-screen) and `HabitStory` (sheet).
- Keep `Sheet.svelte` for Habit story (and other sheets). Start habit is its own modal shell (scrim + full viewport panel), not `Sheet`.
- Home / Welcome wiring: add opens Start; edit opens Story. Domain actions unchanged.

## Start a habit

### Layout (one composition)

Top → bottom:

1. Close control + short title “Start a habit”
2. Large name field as the headline
3. Two equal type tiles: **Check off** / **Amount** (radio-style; selected uses theme accent)
4. When Amount: unit + optional daily goal
5. Primary CTA **Start**; Cancel/Close also available

Default type: Check off. Light copy under the tiles: type can’t be changed later.

### Behaviour

- Focus moves into the modal on open; Escape / Close / Cancel dismisses with no write.
- Validation: empty name → “Give the habit a name”; invalid goal → existing parse/amount messages. Stay open on failure.
- On Start: create subject through the existing add path; close; new list row plays a short entrance; today’s circle stays empty (no entry written).
- Motion: enter/exit the full-screen; reveal amount fields when Amount is chosen. Respect `prefers-reduced-motion` (instant show/hide, no entrance). No confetti, badges, or first-day auto-log.

### Visual direction

- Use the active theme tokens (sky/panel/accent/display font) so Start feels like Streak, not a settings form.
- Type tiles are the visual fork; the name is the hero text control. Avoid card stacks of secondary marketing content.

## Habit story

### Layout

- Bottom sheet `aria-label` / title: “Habit story”. The habit name is the visible headline inside the story block (not duplicated as the only chrome title).
- **Story block first:** habit name, current streak, best streak (`habit.state.best`), fires banked, compact recent strip (same idea as the row’s 14-day strip — display only, not for logging or fire spend).
- **Adjust block second:** editable name; for Amount habits, unit and daily goal; read-only type label (Check off / Amount); Move up / Move down; Delete with existing two-step confirm; **Save** for field edits.

### Behaviour

- Scrim / Escape / Cancel closes without saving field edits.
- Save updates name/unit/goal through the existing edit path (goal-from-today semantics unchanged).
- Reorder applies immediately on Move up/down (current behaviour).
- Delete: first click arms confirm; second confirms; same as today.
- No calendar grid in this sheet; deep history stays on the expanded habit row.

## Data flow

- No schema / sync / `StreakDoc` changes.
- Start → existing add-subject action; no today’s entry.
- Story Save → existing update-subject fields; Move → `moveSubject`; Delete → existing delete with tombstone.
- Welcome still opens Start after dismiss, as it opens add today.

## Errors and accessibility

- Validation copy and rules match today’s HabitSheet (name required; goal number 0…1_000_000 when provided).
- Start and Story are modal dialogs: `aria-modal`, labelled, focus trap, Escape, restore focus to opener.
- Type tiles are a radiogroup (roving tabindex or native radios styled as tiles), not colour-only state.
- Tap targets ≥ 44px; text contrast follows the theme rules already in the app.
- Reduced motion: no list entrance / sheet slide; content still usable.

## Testing

- Start: default Check; Amount reveals unit/goal; empty name blocked; valid create closes and does not mark today; Escape cancels with no subject.
- Story: type read-only; Save updates fields; move up/down called; delete needs second confirm; Cancel leaves store unchanged for field edits.
- Reshape existing `sheets.test.ts` HabitSheet cases onto StartHabit / HabitStory; keep AmountSheet / FireSheet coverage intact.

## Out of scope

- Per-habit appearance (icons, colours).
- Templates, suggestions, or coaching copy beyond the one type-lock hint.
- Auto-complete of today’s log on create.
- Changing fire banking, streak math, or pause-subject (still an open PRD question).
- Desktop-specific Start layout beyond the same full-screen modal working on laptop widths.

## Left to the implementation plan

- Exact component file names and where Home mounts them.
- Whether Start’s modal shell is a new shared `FullScreen` primitive or local to StartHabit.
- Precise motion timings and list-entrance selector (new row only vs remount).
- Copy polish for story empty state (streak 0 / no fires) and Adjust section label.
