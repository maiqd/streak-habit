// The widget carries its own copy of the app's streak, tick and merge rules, because Scriptable runs one plain file.
// These tests hold that copy to the app's code. From src/web: npx vitest run --root ../scriptable
import { readFileSync } from 'node:fs'
import { toggleToday, newDoc } from '../../web/src/lib/domain/actions'
import { deriveHabit } from '../../web/src/lib/domain/streak'
import { reconcile } from '../../web/src/lib/domain/sync'
import { build } from '../build.mjs'
import { phone } from './phone.mjs'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const vectors = JSON.parse(read('../../web/test-vectors/streak.json'))
const widget = await phone('http://localhost').run({
  expose: ['deriveHabit', 'applyTap', 'tapFor', 'reconcile', 'addDays', 'emptyState'],
})

const TODAY = '2026-12-23'
const NOW = new Date(`${TODAY}T10:00:00`)

// Small repeatable random numbers, so a failure can be run again.
function random(seed) {
  return (n) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return Math.floor(seed / 65536) % n
  }
}

function randomHabit(r) {
  const amount = r(2) === 1
  const subject = {
    id: 's', name: 'Habit', type: amount ? 'quantity' : 'check', unit: null, sortOrder: 0,
    goalHistory: amount && r(3) ? [{ from: '2026-11-20', goal: 1 + r(5) }, { from: '2026-12-10', goal: r(4) ? 1 + r(5) : null }] : [],
    createdAt: `2026-11-2${r(9)}T0${r(9)}:00:00.000Z`, updatedAt: '2026-11-20T00:00:00.000Z', deletedAt: null,
  }
  if (r(3) === 0) {
    const from = widget.addDays(TODAY, -r(20))
    subject.pauses = [{ from, to: r(2) ? widget.addDays(from, 1 + r(6)) : null }]
  }
  const entries = []
  for (let i = 0; i < 34; i++) {
    if (r(5) === 0) continue
    entries.push({
      id: `e${i}`, subjectId: 's', date: widget.addDays(TODAY, -i), value: amount ? r(8) : 1, isFireFilled: i > 0 && r(8) === 0,
      createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', deletedAt: r(9) === 0 ? '2026-12-02T00:00:00.000Z' : null,
    })
  }
  return { subject, entries }
}

const habits = (seed, count = 1500) => {
  const r = random(seed)
  return Array.from({ length: count }, () => ({ r, ...randomHabit(r) }))
}
const stateOf = ({ subject, entries }) => ({ ...widget.emptyState('a', 'e'), subjects: [subject], entries })
const valuesToday = (doc) => doc.entries.filter((e) => e.date === TODAY && !e.deletedAt).map((e) => e.value)
const byId = (rows) => [...rows].sort((a, b) => (a.id < b.id ? -1 : 1))

test('streak-widget.js is up to date (if not: node src/scriptable/build.mjs)', () => {
  expect(read('../streak-widget.js') === build()).toBe(true)
})

test.each(vectors)('streak vector: $name', ({ subject, entries, today, expect: want }) => {
  const h = widget.deriveHabit({ goalHistory: [], ...subject }, entries.map((e, i) => ({ id: `e${i}`, deletedAt: null, ...e })), today)
  expect([h.streak, h.best, h.fires]).toEqual([want.streak, want.best, want.fires])
  for (const [date, status] of Object.entries(want.statuses)) expect(h.status(date)).toBe(status)
})

test('streaks, fires and day states equal the app for random habits', () => {
  for (const { subject, entries } of habits(7)) {
    const mine = widget.deriveHabit(subject, entries, TODAY)
    const app = deriveHabit(subject, entries, TODAY)
    expect([mine.streak, mine.best, mine.fires]).toEqual([app.streak, app.best, app.fires])
    for (let i = 0; i < 40; i++) {
      const date = widget.addDays(TODAY, -i)
      expect(mine.status(date)).toBe(app.status(date))
    }
  }
})

test('a tick equals the app, can be undone, and never fires twice or on another day', () => {
  let ticks = 0
  for (const habit of habits(11)) {
    const state = stateOf(habit)
    const offered = widget.tapFor(state, habit.subject, TODAY)
    if (offered !== 'on') {
      // An amount that was typed in the app can't be erased from the widget.
      if (habit.subject.type === 'quantity') expect(offered).toBe(null)
      continue
    }
    ticks++
    const ticked = widget.applyTap(state, 's', TODAY, 'on', NOW, 'new')
    const app = toggleToday({ subjects: [habit.subject], entries: habit.entries }, 's', NOW).doc
    expect(valuesToday(ticked)).toEqual(valuesToday(app))
    const undone = widget.applyTap(ticked, 's', TODAY, 'off', new Date(NOW.getTime() + 5000), 'new2')
    expect(valuesToday(undone)).toEqual(valuesToday(state))
    expect(widget.applyTap(ticked, 's', TODAY, 'on', NOW, 'new3')).toBe(ticked)
    expect(widget.applyTap(state, 's', '2026-12-22', 'on', NOW, 'new4')).toBe(state)
  }
  expect(ticks).toBeGreaterThan(300)
})

test('merging the server state equals the app for random conflicts', () => {
  for (const { r, subject, entries } of habits(13)) {
    const dirty = entries.filter(() => r(3) === 0).map((e) => e.id)
    const changed = entries
      .filter(() => r(4) > 0)
      .map((e) => ({ ...e, value: r(3), updatedAt: r(2) ? '2026-12-03T00:00:00+00:00' : '2026-11-30T00:00:00+00:00' }))
    const tickedElsewhere = {
      id: 'other', subjectId: 's', date: TODAY, value: 1, isFireFilled: false,
      createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-02T00:00:00+00:00', deletedAt: null,
    }
    const server = { accountId: 'a', syncVersion: 9, subjects: [subject], entries: r(2) ? [...changed, tickedElsewhere] : changed }
    const mine = widget.reconcile({ ...stateOf({ subject, entries }), version: 3, dirty }, server, NOW)
    const app = reconcile(
      { ...newDoc(NOW), subjects: [subject], entries, sync: { accountId: 'a', email: 'e', baseVersion: 3, dirtySubjects: [], dirtyEntries: dirty } },
      server, NOW,
    )
    expect(byId(mine.entries)).toEqual(byId(app.entries))
    expect([...mine.dirty].sort()).toEqual([...app.sync.dirtyEntries].sort())
  }
})
