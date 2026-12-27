// Runs the widget against a real API with a throwaway database. It creates accounts, so never point it at production.
//   node src/scriptable/test/server.mjs [http://localhost:5042]
import assert from 'node:assert/strict'
import { phone } from './phone.mjs'

const API = process.argv[2] ?? 'http://localhost:5042'
assert(['localhost', '127.0.0.1'].includes(new URL(API).hostname), 'Only run this against a local API.')

// ---------- The other device: plain API calls ----------

async function post(path, body, token) {
  const r = await fetch(API + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Streak-Request': '1', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  })
  return { status: r.status, json: await r.json().catch(() => null) }
}

const password = 'password123'
async function register(name) {
  const email = `${name}${Date.now()}@example.com`
  const { status, json } = await post('/auth/token/register', { email, password })
  assert.equal(status, 200, JSON.stringify(json))
  return { email, token: json.accessToken }
}

const { email, token } = await register('widget')
const pull = async (as = token) => (await fetch(`${API}/sync`, { headers: { Authorization: `Bearer ${as}` } })).json()

async function push(subjects, entries, as = token) {
  const { accountId, syncVersion } = await pull(as)
  const r = await post('/sync', { schemaVersion: 1, accountId, baseVersion: syncVersion, timeZoneId: null, subjects, entries }, as)
  assert.equal(r.status, 200, JSON.stringify(r.json))
}

const daysAgo = (n) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((v) => String(v).padStart(2, '0')).join('-')
}
const monthAgo = new Date(Date.now() - 30 * 864e5).toISOString()
const subject = (id, name, sortOrder, type = 'check', goal = null) => ({
  id, name, type, sortOrder, unit: goal ? 'km' : null, goalHistory: goal ? [{ from: daysAgo(30), goal }] : [],
  createdAt: monthAgo, updatedAt: monthAgo, deletedAt: null,
})
const entry = (sid, ago, value = 1, at = monthAgo) => ({
  id: `${sid}${ago}`, subjectId: sid, date: daysAgo(ago), value, isFireFilled: false, createdAt: at, updatedAt: at, deletedAt: null,
})
const justNow = () => new Date().toISOString()
const onServer = async (sid) =>
  (await pull()).entries.filter((e) => e.subjectId === sid && e.date === daysAgo(0) && !e.deletedAt).map((e) => e.value)

await push(
  [subject('read', 'Đọc sách', 0), subject('run', 'Run', 1, 'quantity', 5), subject('walk', 'Walk', 2, 'quantity')],
  [...[1, 2, 3, 4].map((n) => entry('read', n)), entry('run', 1, 5), entry('run', 0, 2)],
)

// ---------- The widget ----------

const p = phone(API)
const TOKENS = 'streak-widget.tokens'
const tapOn = (w, sid) => w.all('actions').find((id) => id.startsWith(`${sid}|`))
const shows = (w, text) => w.all('texts').some((t) => t.includes(text))
const editTokens = (change) => p.keys.set(TOKENS, JSON.stringify({ ...JSON.parse(p.keys.get(TOKENS)), ...change }))
const unsent = () => p.state().dirty.length

let passed = 0
async function check(name, run) {
  try {
    await run()
  } catch (e) {
    console.error(`FAILED  ${name}`)
    throw e
  }
  passed++
  console.log(`ok  ${name}`)
}

await check('signed out: explains how to sign in', async () => {
  assert(shows(await p.run(), 'run this script once'))
})

await check('a wrong password is explained, then sign-in works and the password is not saved', async () => {
  p.answers = [{ fields: [email, 'wrongpass'] }, 0, { fields: [` ${email} `, password] }, -1]
  await p.run({ app: true })
  assert(p.alerts[1].includes('Email or password is incorrect'))
  assert(!JSON.stringify([...p.files, ...p.keys]).includes(password))
})

await check('shows the account\'s habits and streaks', async () => {
  const w = await p.run()
  assert(shows(w, 'Đọc sách') && shows(w, '4'))
})

await check('a tap reaches the server, and tapping the outdated picture again changes nothing', async () => {
  const tap = tapOn(await p.run(), 'read')
  const w = await p.run({ tap })
  assert.deepEqual(await onServer('read'), [1])
  assert(shows(w, '5'))
  await p.run({ tap })
  assert.deepEqual(await onServer('read'), [1])
})

await check('an untick reaches the server', async () => {
  await p.run({ tap: tapOn(await p.run(), 'read') })
  assert.deepEqual(await onServer('read'), [])
})

await check('amount 2 of 5: a tick sets 5, an untick brings back 2', async () => {
  const w = await p.run({ tap: tapOn(await p.run(), 'run') })
  assert.deepEqual(await onServer('run'), [5])
  await p.run({ tap: tapOn(w, 'run') })
  assert.deepEqual(await onServer('run'), [2])
})

await check('an amount typed in the app can\'t be erased', async () => {
  await push([], [entry('run', 0, 7, justNow())])
  assert.equal(tapOn(await p.run(), 'run'), undefined)
})

await check('offline: the tick is kept and sent later, next to another device\'s change', async () => {
  const tap = tapOn(await p.run(), 'read')
  p.offline = true
  const w = await p.run({ tap })
  assert(shows(w, '5'))
  assert.equal(unsent(), 1)
  await push([], [entry('walk', 0, 3, justNow())])
  p.offline = false
  assert.equal(tapOn(await p.run(), 'walk'), undefined)
  assert.deepEqual(await onServer('read'), [1])
  assert.equal(unsent(), 0)
})

await check('another device wrote first (409): pulled and sent again', async () => {
  const tap = tapOn(await p.run(), 'read')
  await push([], [entry('walk', 1, 3)])
  await p.run({ tap })
  assert.deepEqual(await onServer('read'), [])
})

await check('ticked on two devices: one entry is left', async () => {
  const tap = tapOn(await p.run(), 'read')
  await push([], [{ ...entry('read', 0, 1, justNow()), id: 'other-device' }])
  await p.run({ tap })
  assert.deepEqual(await onServer('read'), [1])
})

await check('the answer to a push is lost: nothing is doubled', async () => {
  const tap = tapOn(await p.run(), 'read')
  p.loseAnswerTo = '/sync'
  await p.run({ tap })
  assert.equal(unsent(), 1)
  await p.run()
  assert.equal(unsent(), 0)
  assert.deepEqual(await onServer('read'), [])
})

await check('three widgets wake with an expired token: one refresh, nobody is signed out', async () => {
  editTokens({ until: 0 })
  p.requests = []
  await Promise.all([p.run(), p.run({ family: 'small' }), p.run({ family: 'accessoryRectangular' })])
  assert.equal(p.requests.filter((r) => r.includes('refresh')).length, 1)
  assert.equal(p.state().problem, null)
})

await check('a rejected access token recovers', async () => {
  editTokens({ access: 'bad' })
  await p.run()
  assert.equal(p.state().problem, null)
})

await check('locked phone: nothing is overwritten and the last habits stay', async () => {
  const before = JSON.stringify(p.state())
  p.locked = true
  assert(shows(await p.run(), 'Unlock'))
  p.locked = false
  assert.equal(JSON.stringify(p.state()), before)
  const saved = [...p.keys]
  p.keys.clear()
  assert(shows(await p.run(), 'Đọc sách'))
  for (const [k, v] of saved) p.keys.set(k, v)
})

await check('the answer to a refresh is lost: still signed in, and the tick is sent next time', async () => {
  await p.run()
  const before = await onServer('read')
  const tap = tapOn(await p.run(), 'read')
  editTokens({ until: 0 })
  p.loseAnswerTo = 'refresh'
  await p.run({ tap })
  assert.equal(unsent(), 1)
  await p.run()
  assert.equal(unsent(), 0)
  assert.notDeepEqual(await onServer('read'), before)
  await p.run({ tap: tapOn(await p.run(), 'read') })
  assert.deepEqual(await onServer('read'), before)
})

await check('the sign-in has ended: sign in again, and the unsent tick is kept', async () => {
  await p.run()
  const tap = tapOn(await p.run(), 'read')
  editTokens({ until: 0, refresh: 'ended' })
  await p.run({ tap })
  assert(shows(await p.run(), 'Your 1 unsent change will be kept'))
  p.answers = [{ fields: [email, password] }, -1]
  await p.run({ app: true })
  assert.equal(unsent(), 0)
  assert.deepEqual(await onServer('read'), [1])
})

await check('after midnight a tap on yesterday\'s picture is ignored', async () => {
  const tap = tapOn(await p.run(), 'read')
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  const w = await p.run({ tap, now: tomorrow.toISOString() })
  assert.deepEqual(await onServer('read'), [1])
  assert(tapOn(w, 'read').endsWith('|on'))
})

await check('every layout and size draws', async () => {
  for (const layout of ['sun-list', 'fire-list', 'tile-grid', 'focus', 'heat-rows']) {
    for (const family of ['small', 'medium', 'large']) {
      assert((await p.run({ family, parameter: `${layout} neon` })).all('texts').length)
    }
  }
  for (const family of ['accessoryInline', 'accessoryCircular', 'accessoryRectangular']) await p.run({ family })
})

await check('preview, sync now, and sign out, which removes everything', async () => {
  p.answers = ['Preview', 0, 'Sync now', 'Sign out']
  p.requests = []
  await p.run({ app: true })
  assert.equal(p.previews, 1)
  assert(!p.files.size && !p.keys.has(TOKENS))
  assert(p.requests.includes('POST /auth/token/logout'))
})

await check('paused habits are left out, and an account with only paused ones explains itself', async () => {
  const other = await register('paused')
  const pauses = [{ from: daysAgo(3), to: null }]
  await push([{ ...subject('read', 'Read', 0), pauses }, subject('walk', 'Walk', 1)], [], other.token)
  p.answers = [{ fields: [other.email, password] }, -1]
  await p.run({ app: true })
  const w = await p.run()
  assert(shows(w, 'Walk') && !shows(w, 'Read'))
  await push([{ ...subject('walk', 'Walk', 1), pauses, updatedAt: justNow() }], [], other.token)
  assert(shows(await p.run(), 'Resume a habit at habit.datmai.net'))
  p.answers = ['Sign out']
  await p.run({ app: true })
})

await check('an account without habits explains itself', async () => {
  const empty = await register('empty')
  p.answers = [{ fields: [empty.email, password] }, -1]
  await p.run({ app: true })
  assert(shows(await p.run(), 'Add your first habit'))
})

console.log(`${passed} checks passed`)
