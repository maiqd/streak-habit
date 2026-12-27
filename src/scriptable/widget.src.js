// Streak widget for habit.datmai.net
// Guide: https://github.com/maiqd/streak-habit/blob/master/docs/iphone-widget-guide.md
//
// Runs in Scriptable by Simon B. Støvring (https://scriptable.app). Not affiliated with Scriptable.
// Contains outlines of Instrument Serif, Copyright 2022 The Instrument Serif Project Authors
// (https://github.com/Instrument/instrument-serif), SIL Open Font License 1.1 (https://openfontlicense.org).
//
// First time: run this script in Scriptable once and sign in.
// Then add a Scriptable widget, choose this script, and set "When Interacting" to "Run Script".
//
// Edit Widget > Parameter picks the look (layout and theme, in any order), for example: tile-grid matcha
//   layouts: sun-list, fire-list, tile-grid, focus, heat-rows
//   themes:  dawn, high-contrast, sunrise, neon, matcha, aurora, bubblegum, ink, tinder

// The look when Parameter is empty.
const DEFAULT_LOOK = "sun-list dawn"
// Habit names can be read on a locked phone. Set to false to show only the count there.
const NAMES_ON_LOCK_SCREEN = true

const API = "https://api.habit.datmai.net"

// ---------- Dates and streaks: the same rules as the app (src/web/src/lib/domain) ----------

const pad = n => String(n).padStart(2, "0")
const toLocalDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

function addDays(date, n) {
  const [y, m, d] = date.split("-").map(Number)
  // Local noon keeps clock changes from moving the calendar day.
  return toLocalDate(new Date(y, m - 1, d + n, 12))
}

function goalOn(subject, date) {
  let best = null
  for (const g of subject.goalHistory) if (g.from <= date && (!best || g.from > best.from)) best = g
  return best ? best.goal : null
}

// The day of resuming (to) is not paused.
const isPaused = (subject, date) => (subject.pauses || []).some(p => p.from <= date && (p.to == null || date < p.to))

// entries: this habit's entries only.
function deriveHabit(subject, entries, today) {
  const start = toLocalDate(new Date(subject.createdAt))
  const live = new Map()
  for (const e of entries) if (e.deletedAt == null) live.set(e.date, e)

  const kind = date => {
    const e = live.get(date)
    if (!e) return null
    if (e.isFireFilled) return "fire"
    if (subject.type === "check") return "done"
    const goal = goalOn(subject, date)
    const v = e.value ?? 0
    return (goal != null ? v >= goal : v > 0) ? "done" : null
  }
  const status = date => {
    if (date < start) return "before-start"
    if (date > today) return "future"
    return kind(date) ?? (isPaused(subject, date) ? "paused" : date === today ? "today-open" : "missed")
  }

  let streak = 0
  let best = 0
  let bank = 0
  const first = [...live.keys()].sort()[0]
  if (first) {
    for (let d = first; d <= today; d = addDays(d, 1)) {
      const k = kind(d)
      if (k === "fire") {
        if (bank > 0) {
          bank--
          streak++
        } else streak = 0
      } else if (k === "done") streak++
      else if (d < today && !isPaused(subject, d)) streak = 0
      if (k && streak > 0 && streak % 5 === 0) bank = Math.min(3, bank + 1)
      best = Math.max(best, streak)
    }
  }
  return { streak, best, fires: bank, status }
}

// ---------- Changes and merging: pure functions, state in, state out ----------

// state: { accountId, email, version, subjects, entries, dirty: [entry ids], before: { entry id: { date, prev, set } } }
const ms = iso => new Date(iso).getTime()
const isoZ = iso => new Date(iso).toISOString()
const fromWire = r => ({ ...r, createdAt: isoZ(r.createdAt), updatedAt: isoZ(r.updatedAt), deletedAt: r.deletedAt == null ? null : isoZ(r.deletedAt) })
const emptyState = (accountId, email) => ({ accountId, email, version: 0, subjects: [], entries: [], dirty: [], before: {} })
const liveEntry = (state, sid, date) => state.entries.find(e => e.subjectId === sid && e.date === date && e.deletedAt == null) || null

// What a tap on a habit would do right now: "on", "off", or null when the widget must leave the day alone.
function tapFor(state, subject, today) {
  const e = liveEntry(state, subject.id, today)
  if (!e) return "on"
  if (e.isFireFilled) return null
  if (subject.type === "check") return "off"
  const goal = goalOn(subject, today)
  const v = e.value ?? 0
  if (!(goal != null ? v >= goal : v > 0)) return "on"
  // Only take back an amount that this widget filled in, never one typed in the app.
  const b = state.before[e.id]
  return b && b.set === v ? "off" : null
}

// Applies a tap. want is what the tapped widget offered; if the day already looks like that, nothing changes.
function applyTap(state, sid, date, want, now, newId) {
  const subject = state.subjects.find(s => s.id === sid && s.deletedAt == null)
  const today = toLocalDate(now)
  // A tap on a picture from yesterday must not change today.
  if (!subject || date !== today || tapFor(state, subject, today) !== want) return state

  const cur = liveEntry(state, sid, today)
  const stamp = new Date(cur ? Math.max(now.getTime(), ms(cur.updatedAt) + 1) : now.getTime()).toISOString()
  const before = Object.fromEntries(Object.entries(state.before).filter(([, b]) => b.date === today))
  let entry
  if (want === "on") {
    const value = subject.type === "check" ? 1 : (goalOn(subject, today) ?? 1)
    entry = cur
      ? { ...cur, value, isFireFilled: false, updatedAt: stamp }
      : { id: newId, subjectId: sid, date: today, value, isFireFilled: false, createdAt: stamp, updatedAt: stamp, deletedAt: null }
    if (subject.type !== "check") before[entry.id] = { date: today, prev: cur ? cur.value : null, set: value }
  } else {
    const prev = before[cur.id] ? before[cur.id].prev : null
    entry = prev == null ? { ...cur, deletedAt: stamp, updatedAt: stamp } : { ...cur, value: prev, updatedAt: stamp }
    delete before[cur.id]
  }
  return {
    ...state,
    entries: [...state.entries.filter(e => e.id !== entry.id), entry],
    dirty: [...new Set([...state.dirty, entry.id])],
    before,
  }
}

const pendingEntries = state => state.entries.filter(e => state.dirty.includes(e.id))

// Entries of deleted habits go. One live entry per day stays: the newest, then the larger id, as on the server.
function tidy(state, now) {
  const alive = new Set(state.subjects.filter(s => s.deletedAt == null).map(s => s.id))
  const kept = state.entries.filter(e => alive.has(e.subjectId))
  const winners = new Map()
  for (const e of kept) {
    if (e.deletedAt != null) continue
    const key = `${e.subjectId}|${e.date}`
    const w = winners.get(key)
    if (!w || ms(e.updatedAt) > ms(w.updatedAt) || (ms(e.updatedAt) === ms(w.updatedAt) && e.id > w.id)) winners.set(key, e)
  }
  const dirty = new Set(state.dirty)
  const entries = kept.map(e => {
    if (e.deletedAt != null || winners.get(`${e.subjectId}|${e.date}`) === e) return e
    dirty.add(e.id)
    const stamp = new Date(Math.max(now.getTime(), ms(e.updatedAt) + 1)).toISOString()
    return { ...e, deletedAt: stamp, updatedAt: stamp }
  })
  const ids = new Set(entries.map(e => e.id))
  return { ...state, entries, dirty: [...dirty].filter(id => ids.has(id)) }
}

// The server's rows win, except for unsent ticks that are newer.
function reconcile(state, server, now) {
  const dirty = new Set(state.dirty)
  const mine = new Map(state.entries.map(e => [e.id, e]))
  const entries = server.entries.map(fromWire).map(s => {
    const l = mine.get(s.id)
    if (l && dirty.has(s.id) && ms(l.updatedAt) > ms(s.updatedAt)) return l
    dirty.delete(s.id)
    return s
  })
  const known = new Set(entries.map(e => e.id))
  for (const l of state.entries) if (!known.has(l.id) && dirty.has(l.id)) entries.push(l)
  return tidy({ ...state, version: server.syncVersion, subjects: server.subjects.map(fromWire), entries, dirty: [...dirty] }, now)
}

function acknowledge(state, sent, result, now) {
  const dirty = new Set(state.dirty)
  const entries = new Map(state.entries.map(e => [e.id, e]))
  // A row that changed again while it was being sent stays unsent.
  for (const s of sent) if (entries.get(s.id)?.updatedAt === s.updatedAt) dirty.delete(s.id)
  for (const r of result.entries) if (!dirty.has(r.id)) entries.set(r.id, fromWire(r))
  const subjects = new Map(state.subjects.map(s => [s.id, s]))
  for (const r of result.subjects) subjects.set(r.id, fromWire(r))
  return tidy({ ...state, version: result.syncVersion, subjects: [...subjects.values()], entries: [...entries.values()], dirty: [...dirty] }, now)
}

// ---------- Saved on this iPhone ----------

const fm = FileManager.local()
const FILE = fm.joinPath(fm.documentsDirectory(), "streak-widget.json")
const KEYS = "streak-widget.tokens"
const LOCK = "streak-widget.refreshing"

// null when nobody has signed in. Throws when the file is there but can't be read, so it is never overwritten by mistake.
const loadState = () => (fm.fileExists(FILE) ? JSON.parse(fm.readString(FILE)) : null)
const saveState = state => fm.writeString(FILE, JSON.stringify(state))

// Another widget may have saved while this one waited for the network, so always change the newest copy.
function update(accountId, change) {
  const state = loadState()
  if (!state || state.accountId !== accountId) throw new Problem("offline", "The account changed.")
  const next = change(state)
  if (next !== state) saveState(next)
  return next
}

const readKeys = () => (Keychain.contains(KEYS) ? JSON.parse(Keychain.get(KEYS)) : null)
const saveKeys = t => Keychain.set(KEYS, JSON.stringify({ access: t.accessToken, refresh: t.refreshToken, until: Date.now() + (t.expiresIn - 60) * 1000 }))
const dropKeys = () => [KEYS, LOCK].forEach(k => Keychain.contains(k) && Keychain.remove(k))

// ---------- Server ----------

// kind: "offline" (try again later), "sign-in", or "refused" (the server said no)
class Problem extends Error {
  constructor(kind, message) {
    super(message)
    this.kind = kind
  }
}

const wait = millis => new Promise(done => Timer.schedule(millis, false, done))

async function send(method, path, { body, token, seconds = 6 } = {}) {
  const r = new Request(API + path)
  r.method = method
  r.timeoutInterval = seconds
  r.headers = { "Content-Type": "application/json", "X-Streak-Request": "1", ...(token ? { Authorization: `Bearer ${token}` } : {}) }
  if (body) r.body = JSON.stringify(body)
  let text
  try {
    text = await r.loadString()
  } catch (e) {
    throw new Problem("offline", "Could not reach the server.")
  }
  const status = r.response.statusCode
  let json = null
  try {
    json = JSON.parse(text)
  } catch (e) {
    // 204 has no body, and a proxy may answer with a web page.
  }
  if (status >= 200 && status < 300 && status !== 204 && !json) throw new Problem("offline", "The server sent an unexpected answer.")
  return { status, json, error: json?.error || `The server answered ${status}.` }
}

// A refresh token works once. Two widgets can wake together, so only one may use it; the other waits for the new one.
async function refreshKeys(used) {
  const changed = () => {
    const k = readKeys()
    return k && k.refresh !== used ? k : null
  }
  const lockedAt = () => (Keychain.contains(LOCK) ? Number(Keychain.get(LOCK)) : 0)
  for (let i = 0; i < 12 && Date.now() - lockedAt() < 15000; i++) {
    await wait(400)
    if (changed()) return changed()
  }
  if (Date.now() - lockedAt() < 15000) throw new Problem("offline", "Another widget is signing in.")
  Keychain.set(LOCK, String(Date.now()))
  try {
    const keys = readKeys()
    if (keys.refresh !== used) return keys
    // A longer limit here: an answer that gets lost would sign the widget out.
    const res = await send("POST", "/auth/token/refresh", { body: { refreshToken: keys.refresh }, seconds: 14 })
    if (res.status === 200) {
      saveKeys(res.json)
      return readKeys()
    }
    if (res.status === 401) {
      await wait(800)
      if (changed()) return changed()
      throw new Problem("sign-in", "Please sign in again.")
    }
    throw new Problem("offline", res.error)
  } finally {
    Keychain.set(LOCK, "0")
  }
}

async function call(method, path, body) {
  let keys = readKeys()
  // The Keychain can be closed while the phone is locked, so this is not proof of being signed out.
  if (!keys) throw new Problem("offline", "The saved sign-in can't be read right now.")
  if (Date.now() >= keys.until) keys = await refreshKeys(keys.refresh)
  let res = await send(method, path, { body, token: keys.access })
  if (res.status === 401) {
    keys = await refreshKeys(keys.refresh)
    res = await send(method, path, { body, token: keys.access })
  }
  if (res.status === 401) throw new Problem("sign-in", "Please sign in again.")
  return res
}

async function pull(accountId) {
  const { version } = loadState()
  const res = await call("GET", `/sync?accountId=${encodeURIComponent(accountId)}&since=${version}`)
  if (res.status === 204) return
  if (res.status !== 200) throw new Problem("offline", res.error)
  if (res.json.accountId !== accountId) throw new Problem("sign-in", "This account was replaced. Please sign in again.")
  update(accountId, s => reconcile(s, res.json, new Date()))
}

async function sync(accountId, pullFirst) {
  let mustPull = pullFirst
  for (let i = 0; i < 3; i++) {
    if (mustPull) await pull(accountId)
    const state = loadState()
    const sent = pendingEntries(state)
    if (!sent.length) return
    const res = await call("POST", "/sync", {
      schemaVersion: 1, accountId, baseVersion: state.version, timeZoneId: null, subjects: [], entries: sent,
    })
    if (res.status === 200) {
      update(accountId, s => acknowledge(s, sent, res.json, new Date()))
      if (!pendingEntries(loadState()).length) return
    } else if (res.status === 409 || res.status === 403) mustPull = true
    else if (res.status === 408 || res.status === 429 || res.status >= 500 || res.status === 404) throw new Problem("offline", res.error)
    else throw new Problem("refused", res.error)
  }
}

// Syncs and remembers how it went. Never throws.
async function trySync(accountId, pullFirst) {
  let problem = null
  try {
    await sync(accountId, pullFirst)
  } catch (e) {
    problem = { kind: e.kind || "refused", message: String(e.message || e) }
  }
  try {
    update(accountId, s => ({ ...s, problem, syncedAt: problem ? s.syncedAt : Date.now() }))
  } catch (e) {
    // The account was removed meanwhile, or the file can't be written now.
  }
  return problem
}

// ---------- What the widget shows ----------

let HABITS = []
let openHabits = []
let total = 0
let doneCount = 0
let progress = 0
let riskCount = 0
let headline = ""
let summary = ""
let waiting = false
let allPaused = false

const isDone = h => h.done
const streakOf = h => h.streak
const atRisk = h => h.risk

const WORDS = ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen", "Twenty"]

function prepare(state, now) {
  const today = toLocalDate(now)
  // Like the app: from 18:00, an open habit with a running streak is at risk.
  const evening = now.getHours() >= 18
  const live = state.subjects.filter(s => s.deletedAt == null)
  // Paused habits are resumed in the app, so there is nothing to do for them here.
  HABITS = live
    .filter(s => !isPaused(s, today))
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(s => {
      const d = deriveHabit(s, state.entries.filter(e => e.subjectId === s.id), today)
      const e = liveEntry(state, s.id, today)
      const value = e && !e.isFireFilled ? (e.value ?? 0) : 0
      const goal = goalOn(s, today)
      const done = d.status(today) === "done"
      return {
        id: s.id, name: s.name, amount: s.type !== "check", streak: d.streak, done,
        fire: d.status(today) === "fire",
        completion: done ? 1 : goal > 0 ? Math.min(value / goal, 1) : 0,
        risk: evening && !done && d.streak > 0,
        tap: tapFor(state, s, today), today,
        past: Array.from({ length: 13 }, (_, i) => d.status(addDays(today, i - 13))),
      }
    })
  openHabits = HABITS.filter(h => !h.done)
  total = HABITS.length
  allPaused = !total && live.length > 0
  doneCount = total - openHabits.length
  progress = total ? HABITS.reduce((n, h) => n + h.completion, 0) / total : 0
  riskCount = HABITS.filter(h => h.risk).length
  headline = doneCount === 0 ? "Let's begin." : !openHabits.length ? "The sun is up." : `${WORDS[doneCount - 1] || doneCount} down.`
  summary = !openHabits.length ? "Streak saved" : riskCount ? `${riskCount} at risk` : `${openHabits.length} to go`
  waiting = state.dirty.length > 0
}

// ---------- Themes, copied from the app (src/web/src/lib/theme/builtin.ts) ----------

const THEMES = {
/*THEMES*/
}

const LAYOUTS = { "sun-list": sunList, "fire-list": fireList, "tile-grid": tileGrid, "focus": focus, "heat-rows": heatRows }
const words = `${args.widgetParameter || ""} ${DEFAULT_LOOK} sun-list dawn`.toLowerCase().split(/[\s,]+/)
let layout = words.find(w => LAYOUTS[w])
const theme = THEMES[words.find(w => THEMES[w])]

// Dawn has a light and a dark palette, so its colours follow the phone.
function color(key, alpha = 1) {
  const light = new Color(theme.light[key], alpha)
  return theme.dark ? Color.dynamic(light, new Color(theme.dark[key], alpha)) : light
}

const WHITE = new Color("#ffffff")
// Pictures are drawn in white and tinted, so they follow light and dark too.

// ---------- Instrument Serif, the app's display font (credit and license at the top) ----------

const GLYPHS = {
/*GLYPHS*/
}

function canvas(w, h) {
  const c = new DrawContext()
  c.size = new Size(w, h)
  c.opaque = false
  c.respectScreenScale = true
  return c
}

const serifWidth = (text, size) => [...text].reduce((n, ch) => n + GLYPHS[ch][0], 0) * (size / 200)

function serifImage(text, size) {
  const k = size / 200
  const w = Math.ceil(serifWidth(text, size)) + 2
  const h = Math.ceil(size * 0.98)
  const c = canvas(w, h)
  c.setFillColor(WHITE)
  let left = 1
  const base = size * 0.74
  const at = (a, i) => new Point(left + a[i] * k, base + a[i + 1] * k)
  for (const ch of text) {
    const [advance, outline] = GLYPHS[ch]
    if (outline) {
      const p = new Path()
      for (const step of outline.split(" ")) {
        const a = step.slice(1).split(",").map(Number)
        if (step[0] === "M") p.move(at(a, 0))
        else if (step[0] === "L") p.addLine(at(a, 0))
        else if (step[0] === "Q") p.addQuadCurve(at(a, 2), at(a, 0))
        else if (step[0] === "C") p.addCurve(at(a, 4), at(a, 0), at(a, 2))
        else p.closeSubpath()
      }
      c.addPath(p)
      c.fillPath()
    }
    left += advance * k
  }
  return { image: c.getImage(), size: new Size(w, h) }
}

// Text in the theme's display font. maxWidth shrinks long text.
function display(parent, text, size, tint, maxWidth = 0) {
  text = String(text)
  if (theme.display === "instrument" && [...text].every(ch => GLYPHS[ch])) {
    const fit = maxWidth ? Math.min(size, (size * maxWidth) / serifWidth(text, size)) : size
    const s = serifImage(text, fit)
    const i = parent.addImage(s.image)
    i.imageSize = s.size
    i.tintColor = tint
    return
  }
  const t = parent.addText(text)
  t.font = theme.display === "system" ? Font.regularSystemFont(size * 0.7) : new Font("Georgia", size * 0.8)
  t.textColor = tint
  t.lineLimit = 1
  t.minimumScaleFactor = 0.6
}

// ---------- The app's parts ----------

function text(parent, value, font, tint) {
  const t = parent.addText(String(value))
  t.font = font
  t.textColor = tint
  t.lineLimit = 1
  t.minimumScaleFactor = 0.8
}

function flamePath(k) {
  const at = (x, y) => new Point(x * k, y * k)
  const p = new Path()
  p.move(at(12, 2))
  p.addCurve(at(17, 13), at(13, 6), at(17, 8))
  p.addCurve(at(12, 18), at(17, 15.76), at(14.76, 18))
  p.addCurve(at(7, 13), at(9.24, 18), at(7, 15.76))
  p.addCurve(at(9, 9), at(7, 11), at(8, 10))
  p.addCurve(at(11, 12), at(9, 11), at(10, 12))
  p.addCurve(at(12, 2), at(11, 8), at(10, 6))
  p.closeSubpath()
  return p
}

// size is the height of the visible flame.
function flame(parent, size, lit, tint) {
  const k = size / 18
  const c = canvas(24 * k, 20 * k)
  c.addPath(flamePath(k))
  if (lit) {
    c.setFillColor(WHITE)
    c.fillPath()
    c.addPath(flamePath(k))
  }
  c.setStrokeColor(new Color("#ffffff", lit ? 1 : 0.6))
  c.setLineWidth(2 * k)
  c.strokePath()
  const i = parent.addImage(c.getImage())
  i.imageSize = new Size(24 * k, 20 * k)
  i.tintColor = tint
}

// One picture per circle. The check is cut out, so the sky shows through.
function tapCircle(parent, h, size) {
  if (h.amount && !h.done && !h.fire) {
    parent.addImage(ringImage(h.completion, size)).imageSize = new Size(size, size)
    return
  }
  const symbol = SFSymbol.named(h.done ? "checkmark.circle.fill" : h.fire ? "flame.circle" : "circle")
  symbol.applyFont(size > 40 ? Font.thinSystemFont(size) : Font.regularSystemFont(size))
  const i = parent.addImage(symbol.image)
  i.imageSize = new Size(size, size)
  i.tintColor = color(h.done || h.fire ? "accent" : "ring")
}

// Amounts show how much is done as a ring, like the app.
function ringImage(completion, size) {
  const c = canvas(size, size)
  const width = size > 40 ? 4 : 2
  const mid = size / 2
  const r = mid - width / 2
  c.setLineWidth(width)
  c.setStrokeColor(quiet())
  c.strokeEllipse(new Rect(mid - r, mid - r, r * 2, r * 2))
  if (completion > 0) {
    const p = new Path()
    const steps = Math.max(2, Math.ceil(60 * completion))
    for (let i = 0; i <= steps; i++) {
      const a = ((i / steps) * completion - 0.25) * Math.PI * 2
      const at = new Point(mid + Math.cos(a) * r, mid + Math.sin(a) * r)
      if (i) p.addLine(at)
      else p.move(at)
    }
    c.addPath(p)
    c.setStrokeColor(new Color(theme.light.accent))
    c.strokePath()
  }
  return c.getImage()
}

// The colour of an empty day or ring. A picture can't follow light and dark, so Dawn uses a see-through grey that suits both.
const quiet = () => (theme.dark ? new Color("#8f93c4", 0.32) : new Color(theme.light.track))

// Past days and today as one picture. after is empty space on the right, so numbers of any width line up.
function dots(parent, h, count, size, gap, radius, after) {
  const w = count * size + (count - 1) * gap
  const c = canvas(w + after, size)
  const accent = new Color(theme.light.accent)
  const days = [...h.past.slice(-(count - 1)), h.done ? "done" : h.fire ? "fire" : "today-open"]
  days.forEach((d, i) => {
    if (d === "paused") {
      // A short bar: the streak waits.
      c.setFillColor(quiet())
      c.fillRect(new Rect(i * (size + gap), size / 2 - 1, size, 2))
      return
    }
    // Filled: done. Thick outline: covered by a fire. Thin outline: today, not done yet.
    const line = d === "fire" ? 1.6 : d === "today-open" ? 1 : 0
    const p = new Path()
    p.addRoundedRect(new Rect(i * (size + gap) + line / 2, line / 2, size - line, size - line), radius - line / 2, radius - line / 2)
    c.addPath(p)
    if (line) {
      c.setStrokeColor(accent)
      c.setLineWidth(line)
      c.strokePath()
    } else {
      c.setFillColor(d === "done" ? accent : quiet())
      c.fillPath()
    }
  })
  parent.addImage(c.getImage()).imageSize = new Size(w + after, size)
}

function habitStack(parent, h) {
  const s = parent.addStack()
  // The tap carries the day and the wanted result, so a tap on an outdated picture can't undo anything.
  if (h.tap) s.setAction(`${h.name}, ${h.done ? "done" : "not done"}`, { id: `${h.id}|${h.today}|${h.tap}` })
  return s
}

// "+2 more" when not every habit fits, and a small cloud while a change waits to be sent.
function notes(parent, shown) {
  const more = total - shown
  if (more > 0) text(parent, `+${more} more`, Font.regularSystemFont(11), color("textMuted"))
  if (waiting) {
    if (more > 0) parent.addSpacer(4)
    const i = parent.addImage(SFSymbol.named("icloud.slash").image)
    i.imageSize = new Size(13, 13)
    i.tintColor = color("textMuted")
  }
}

function mix(a, b, t) {
  const n = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16))
  const [x, y] = [n(a), n(b)]
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("")
}

// The app's rising sun. The bottom edge of the picture is the horizon. r is the sun's radius.
function sunImage(w, h, r, accent, core) {
  const c = canvas(w, h)
  const x = w / 2
  const k = r / 88
  const y = h + (1 - 2 * progress) * r
  const disc = (cy, radius, col) => {
    c.setFillColor(col)
    c.fillEllipse(new Rect(x - radius, cy - radius, radius * 2, radius * 2))
  }
  const rays = 50
  c.setStrokeColor(new Color(accent, 0.3))
  c.setLineWidth(Math.max(1, 1.5 * k))
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2
    const p = new Path()
    p.move(new Point(x + Math.cos(a) * 103 * k, y + Math.sin(a) * 103 * k))
    p.addLine(new Point(x + Math.cos(a) * 118 * k, y + Math.sin(a) * 118 * k))
    c.addPath(p)
    c.strokePath()
  }
  disc(y, 100 * k, new Color(accent, 0.15))
  if (core) {
    // A soft glow made of many thin discs.
    for (let i = 0; i <= 28; i++) {
      const t = i / 28
      disc(y - 0.3 * r * t, r * (1 - t) + 0.5, new Color(mix(accent, core, 0.18 + 0.82 * t)))
    }
  } else {
    disc(y, r, new Color(accent))
  }
  return c.getImage()
}

// The sun sitting on the horizon line.
function sunHero(parent, w, h, r) {
  const s = parent.addStack()
  s.layoutVertically()
  s.size = new Size(w, h + 1)
  s.addImage(sunImage(w, h, r, theme.light.accent, "#ffd29b")).imageSize = new Size(w, h)
  const line = s.addStack()
  line.size = new Size(w, 1)
  line.backgroundColor = color("text", 0.2)
  line.addSpacer()
}

function sky() {
  const w = new ListWidget()
  const g = new LinearGradient()
  const pick = i => {
    const get = p => new Color(p.bg[Math.min(i, p.bg.length - 1)])
    return theme.dark ? Color.dynamic(get(theme.light), get(theme.dark)) : get(theme.light)
  }
  g.colors = [pick(0), pick(1), pick(2)]
  g.locations = [0, 0.34, 0.9]
  g.startPoint = new Point(0, 0)
  g.endPoint = new Point(0, 1)
  w.backgroundGradient = g
  return w
}

// The widget's size in points.
function widgetSize(family) {
  const big = Device.screenSize().width >= 414
  const side = big ? 170 : 160
  const wide = big ? 364 : 342
  return family === "small" ? [side, side] : [wide, family === "large" ? (big ? 382 : 358) : side]
}

// A name in a fixed width, so a long one is cut instead of pushing the streak away.
function nameText(parent, h, width, font) {
  const s = parent.addStack()
  s.size = new Size(width, 0)
  text(s, h.name, font, color("text"))
  s.addSpacer()
}

const serifNumber = (parent, h, size) => display(parent, streakOf(h), size, color(atRisk(h) ? "risk" : "accent"))
// Where not every habit fits, open ones come first.
const serifWidthOf = (h, size) => (theme.display === "instrument" ? serifWidth(String(streakOf(h)), size) : String(streakOf(h)).length * size * 0.45)
const openFirst = n => (HABITS.length <= n ? HABITS : [...openHabits, ...HABITS.filter(isDone)].slice(0, n))

// ---------- Sun list ----------

function sunRow(parent, h, width, height, small) {
  const row = habitStack(parent, h)
  row.size = new Size(width, height)
  row.centerAlignContent()
  const n = String(streakOf(h))
  const size = small ? 18 : 21
  const gap = small ? 7 : 9
  const numberWidth = Math.max(20, n.length * (small ? 8.5 : 10.5))
  const dotsWidth = small ? 6 : 61
  tapCircle(row, h, size)
  row.addSpacer(gap)
  nameText(row, h, width - size - gap - dotsWidth - numberWidth - 2, Font.semiboldSystemFont(small ? 13 : 15))
  row.addSpacer()
  if (!small) dots(row, h, 7, 5, 3, 2.5, 8 + Math.max(0, 20 - n.length * 10))
  text(row, n, Font.semiboldSystemFont(small ? 13 : 16), color(atRisk(h) ? "risk" : "textMuted"))
}

function sunList(family) {
  const [W, H] = widgetSize(family)
  const w = sky()
  if (family === "small") {
    w.setPadding(9, 13, 9, 13)
    const top = w.addStack()
    top.layoutVertically()
    sunHero(top, W - 26, 34, 14.5)
    w.addSpacer(3)
    for (const h of openFirst(4)) sunRow(w, h, W - 26, 26, true)
    return w
  }
  if (family === "large") {
    w.setPadding(10, 18, 10, 18)
    const top = w.addStack()
    top.layoutVertically()
    sunHero(top, W - 36, 84, 35)
    w.addSpacer(6)
    const head = w.addStack()
    head.centerAlignContent()
    display(head, headline, 32, color("text"), 200)
    head.addSpacer()
    notes(head, 8)
    w.addSpacer(2)
    for (const h of openFirst(8)) sunRow(w, h, W - 36, 26, false)
    w.addSpacer()
    return w
  }
  w.setPadding(0, 0, 0, 14)
  const page = w.addStack()
  page.centerAlignContent()
  const left = page.addStack()
  left.layoutVertically()
  left.size = new Size(124, H)
  left.addSpacer(12)
  sunHero(left, 124, 92, 39)
  left.addSpacer(8)
  const head = left.addStack()
  head.addSpacer(14)
  display(head, headline, 25, color("text"), 108)
  if (total > 5 || waiting) {
    const more = left.addStack()
    more.addSpacer(16)
    notes(more, 5)
  }
  left.addSpacer()
  page.addSpacer(12)
  const list = page.addStack()
  list.layoutVertically()
  for (const h of openFirst(5)) sunRow(list, h, W - 150, 28, false)
  return w
}

// ---------- Fire hero ----------

function fireList(family) {
  const [W, H] = widgetSize(family)
  const small = family === "small"
  const large = family === "large"
  const shown = small ? 4 : large ? 10 : 5
  const w = sky()
  const tint = color(riskCount ? "risk" : "accent")
  if (small || large) {
    w.setPadding(10, 9, 10, 9)
    const top = w.addStack()
    top.centerAlignContent()
    top.addSpacer(2)
    flame(top, 24, true, tint)
    top.addSpacer(3)
    display(top, summary, large ? 32 : 23, color(riskCount ? "risk" : "text"), large ? 220 : 104)
    if (large) {
      top.addSpacer()
      notes(top, shown)
      top.addSpacer(6)
    }
    w.addSpacer(6)
  } else {
    w.setPadding(0, 0, 0, 10)
  }
  const page = w.addStack()
  page.centerAlignContent()
  if (!small && !large) {
    const left = page.addStack()
    left.layoutVertically()
    left.size = new Size(112, H)
    left.addSpacer()
    const f = left.addStack()
    f.addSpacer()
    flame(f, 66, true, tint)
    f.addSpacer()
    left.addSpacer(2)
    const n = left.addStack()
    n.addSpacer()
    display(n, summary, 26, color(riskCount ? "risk" : "text"), 96)
    n.addSpacer()
    if (total > shown || waiting) {
      const more = left.addStack()
      more.addSpacer()
      notes(more, shown)
      more.addSpacer()
    }
    left.addSpacer()
  }
  const list = page.addStack()
  list.layoutVertically()
  list.spacing = 4
  const width = small || large ? W - 18 : W - 122
  for (const h of openFirst(shown)) {
    const row = habitStack(list, h)
    row.size = new Size(width, small ? 25 : 26)
    row.centerAlignContent()
    row.backgroundColor = color("panel")
    row.cornerRadius = 10
    row.setPadding(0, 5, 0, 9)
    tapCircle(row, h, 18)
    row.addSpacer(8)
    nameText(row, h, width - 18 - 8 - 14 - 16 - Math.max(14, serifWidthOf(h, 19)) - 4, Font.semiboldSystemFont(small ? 13 : 14))
    row.addSpacer()
    flame(row, 11, streakOf(h) > 0, color(atRisk(h) ? "risk" : "accent"))
    serifNumber(row, h, 19)
  }
  if (large) w.addSpacer()
  return w
}

// ---------- Tile grid ----------

function tileGrid(family) {
  const [W, H] = widgetSize(family)
  const small = family === "small"
  const w = sky()
  const pad = 9
  const gap = 6
  const cols = small ? 2 : 3
  const tw = (W - pad * 2 - gap * (cols - 1)) / cols
  const lines = family === "large" ? 4 : 2
  const th = (H - pad * 2 - gap * (lines - 1)) / lines
  const shown = small ? 4 : lines * cols - 1
  w.setPadding(pad, pad, pad, pad)
  const cells = small ? openFirst(shown) : [...openFirst(shown), null]
  const grid = w.addStack()
  grid.layoutVertically()
  grid.spacing = gap
  for (let r = 0; r * cols < cells.length; r++) {
    const line = grid.addStack()
    line.spacing = gap
    for (const h of cells.slice(r * cols, r * cols + cols)) {
      const tile = h ? habitStack(line, h) : line.addStack()
      tile.layoutVertically()
      tile.size = new Size(tw, th)
      if (!h) {
        // The app's summary line takes the last tile.
        tile.addSpacer()
        const f = tile.addStack()
        f.addSpacer()
        flame(f, 24, true, color(riskCount ? "risk" : "accent"))
        f.addSpacer()
        const s = tile.addStack()
        s.addSpacer()
        display(s, summary, 21, color(riskCount ? "risk" : "text"), tw - 8)
        s.addSpacer()
        if (total > shown || waiting) {
          const more = tile.addStack()
          more.addSpacer()
          notes(more, shown)
          more.addSpacer()
        }
        tile.addSpacer()
        continue
      }
      tile.backgroundColor = color("panel")
      tile.cornerRadius = 16
      if (atRisk(h)) {
        tile.borderColor = color("risk")
        tile.borderWidth = 1
      }
      tile.setPadding(small ? 6 : 7, small ? 5 : 9, 8, small ? 6 : 8)
      const top = tile.addStack()
      top.centerAlignContent()
      flame(top, small ? 11 : 15, streakOf(h) > 0, color(atRisk(h) ? "risk" : "accent"))
      serifNumber(top, h, small ? (streakOf(h) > 99 ? 19 : 25) : 30)
      top.addSpacer()
      tapCircle(top, h, small ? 19 : 24)
      tile.addSpacer()
      const name = tile.addStack()
      name.addSpacer(2)
      text(name, h.name, Font.boldSystemFont(small ? 12 : 13), color("text"))
      name.addSpacer()
    }
  }
  w.addSpacer()
  return w
}

// ---------- Focus ----------

function focus(family) {
  const [W, H] = widgetSize(family)
  const small = family === "small"
  const large = family === "large"
  // Small and large stack everything; medium puts the circle beside the name.
  const stacked = small || large
  const w = sky()
  // The first open habit; a tick moves on to the next one.
  const h = openHabits[0] || HABITS[HABITS.length - 1]
  w.setPadding(9, 9, 9, 9)
  const card = habitStack(w, h)
  card.size = new Size(W - 18, H - 18)
  card.backgroundColor = color("panel")
  card.cornerRadius = 18
  card.centerAlignContent()
  if (atRisk(h)) {
    card.borderColor = color("risk")
    card.borderWidth = 1.5
  }
  const info = stacked ? card : card.addStack()
  info.layoutVertically()
  const line = add => {
    const s = info.addStack()
    s.centerAlignContent()
    if (stacked) s.addSpacer()
    add(s)
    s.addSpacer()
  }
  const progressDots = s => {
    s.spacing = 6
    for (const x of HABITS.slice(0, 12)) {
      const d = s.addStack()
      d.size = new Size(7, 7)
      d.cornerRadius = 3.5
      d.backgroundColor = color(isDone(x) ? "accent" : "track")
      d.addSpacer()
    }
    notes(s, total)
  }
  const streak = s => {
    flame(s, 11, streakOf(h) > 0, color(atRisk(h) ? "risk" : "accent"))
    text(s, `${streakOf(h)} day streak`, Font.regularSystemFont(13), color(atRisk(h) ? "risk" : "textMuted"))
  }
  if (stacked) {
    info.setPadding(large ? 24 : 9, 6, large ? 24 : 10, 6)
    line(s => display(s, h.name, large ? 44 : 25, color("text"), W - 40))
    info.addSpacer()
    line(s => tapCircle(s, h, large ? 150 : 60))
    info.addSpacer()
    line(streak)
    if (large) {
      info.addSpacer(16)
      line(progressDots)
    }
    return w
  }
  card.setPadding(16, 20, 16, 20)
  info.size = new Size(W - 18 - 40 - 106, H - 50)
  line(s => display(s, h.name, 38, color("text"), 160))
  info.addSpacer(3)
  line(streak)
  info.addSpacer()
  line(progressDots)
  card.addSpacer()
  tapCircle(card, h, 100)
  return w
}

// ---------- Heat rows ----------

function heatRows(family) {
  const [W] = widgetSize(family)
  const small = family === "small"
  const shown = small ? 4 : family === "large" ? 11 : 5
  const w = sky()
  w.setPadding(8, 9, 8, 9)
  if (family !== "large") w.addSpacer()
  const list = w.addStack()
  list.layoutVertically()
  list.spacing = 3
  for (const h of openFirst(shown)) {
    const row = habitStack(list, h)
    row.size = new Size(W - 18, small ? 33 : 26)
    row.centerAlignContent()
    row.backgroundColor = color("panel")
    row.cornerRadius = 9
    row.setPadding(0, 5, 0, 8)
    tapCircle(row, h, 18)
    row.addSpacer(8)
    // The small size puts the days under the name, the medium size beside it.
    const body = small ? row.addStack() : row
    if (small) {
      body.layoutVertically()
      body.spacing = 3
    }
    const width = serifWidthOf(h, 20)
    const room = W - 18 - 18 - 8 - 13 - Math.max(20, width) - 4
    nameText(body, h, small ? room : room - 14 * 8.5 - 13 * 2 - 6, Font.boldSystemFont(small ? 12 : 14))
    if (!small) body.addSpacer()
    dots(body, h, small ? 9 : 14, small ? 6.5 : 8.5, 2, 2, small ? 0 : 6 + Math.max(0, 20 - width))
    if (small) row.addSpacer()
    serifNumber(row, h, 20)
  }
  w.addSpacer()
  return w
}

// ---------- Lock Screen: view only, one colour ----------

function lock(family) {
  const w = new ListWidget()
  const count = `${doneCount} of ${total} done`
  if (family === "accessoryInline") {
    w.addText(`Streak: ${count}`)
    return w
  }
  const horizon = (parent, width) => {
    const line = parent.addStack()
    line.size = new Size(width, 1.5)
    line.backgroundColor = WHITE
    line.addSpacer()
  }
  if (family === "accessoryCircular") {
    w.addAccessoryWidgetBackground = true
    w.setPadding(0, 0, 0, 0)
    const s = w.addStack()
    s.layoutVertically()
    s.size = new Size(58, 58)
    s.addSpacer(3)
    s.addImage(sunImage(58, 32, 13.5, "#ffffff")).imageSize = new Size(58, 32)
    horizon(s, 58)
    const n = s.addStack()
    n.addSpacer()
    text(n, `${doneCount}/${total}`, Font.semiboldSystemFont(14), WHITE)
    n.addSpacer()
    s.addSpacer()
    return w
  }
  w.setPadding(0, 0, 0, 0)
  const row = w.addStack()
  row.centerAlignContent()
  const sun = row.addStack()
  sun.layoutVertically()
  sun.size = new Size(44, 38)
  sun.addImage(sunImage(44, 36, 15, "#ffffff")).imageSize = new Size(44, 36)
  horizon(sun, 44)
  row.addSpacer(9)
  const info = row.addStack()
  info.layoutVertically()
  info.spacing = 1
  text(info, headline, Font.semiboldSystemFont(14), WHITE)
  text(info, count, Font.regularSystemFont(13), WHITE)
  text(info, !openHabits.length ? "Back tomorrow" : NAMES_ON_LOCK_SCREEN ? "Left: " + openHabits.map(h => h.name).join(", ") : `${openHabits.length} to go`, Font.regularSystemFont(13), WHITE)
  row.addSpacer()
  return w
}

// A short text instead of habits: signed out, or nothing to show yet.
function message(family, title, body) {
  if (family.startsWith("accessory")) {
    const w = new ListWidget()
    w.addText(family === "accessoryRectangular" ? `${title}. ${body}` : family === "accessoryInline" ? title : "!").font = Font.regularSystemFont(13)
    return w
  }
  const w = sky()
  w.setPadding(14, 16, 14, 16)
  display(w, title, 27, color("text"), widgetSize(family)[0] - 32)
  w.addSpacer(4)
  const t = w.addText(body)
  t.font = Font.regularSystemFont(13)
  t.textColor = color("textMuted")
  w.addSpacer()
  return w
}

// ---------- In the Scriptable app ----------

async function tell(title, body) {
  const a = new Alert()
  a.title = title
  a.message = body
  a.addAction("OK")
  await a.presentAlert()
}

async function confirm(title, body, yes) {
  const a = new Alert()
  a.title = title
  a.message = body
  a.addDestructiveAction(yes)
  a.addCancelAction("Cancel")
  return (await a.presentAlert()) === 0
}

const changes = n => `${n} unsent ${n === 1 ? "change" : "changes"}`

async function signIn(old) {
  let email = old ? old.email : ""
  while (true) {
    const a = new Alert()
    a.title = "Sign in to Streak"
    a.message = "Use your habit.datmai.net account. Your password is sent once to sign in and is not saved."
    a.addTextField("Email", email)
    a.addSecureTextField("Password", "")
    a.addAction("Sign in")
    a.addCancelAction("Cancel")
    if ((await a.presentAlert()) !== 0) return false
    email = a.textFieldValue(0).trim()
    try {
      const res = await send("POST", "/auth/token", { body: { email, password: a.textFieldValue(1) }, seconds: 15 })
      if (res.status !== 200) throw new Problem("refused", res.error)
      const got = await send("GET", "/sync", { token: res.json.accessToken, seconds: 15 })
      if (got.status !== 200) throw new Problem("offline", got.error)
      // The same account keeps its unsent ticks. Another account starts empty.
      const now = loadState()
      const same = now && now.accountId === got.json.accountId
      if (now && !same && now.dirty.length && !(await confirm("Switch account?", `${changes(now.dirty.length)} of ${now.email} will be lost.`, "Switch"))) {
        await send("POST", "/auth/token/logout", { body: { refreshToken: res.json.refreshToken } }).catch(() => {})
        return false
      }
      saveKeys(res.json)
      const base = same ? loadState() : emptyState(got.json.accountId, res.json.email)
      saveState({ ...reconcile(base, got.json, new Date()), email: res.json.email, problem: null, syncedAt: Date.now() })
      return true
    } catch (e) {
      await tell("Could not sign in", String(e.message || e))
    }
  }
}

async function signOut(state) {
  if (state.dirty.length) await trySync(state.accountId, false)
  const unsent = loadState().dirty.length
  if (unsent && !(await confirm("Sign out?", `${changes(unsent)} could not be sent and will be lost.`, "Sign out"))) return
  const keys = readKeys()
  if (keys) {
    try {
      await send("POST", "/auth/token/logout", { body: { refreshToken: keys.refresh } })
    } catch (e) {
      await tell("Signed out on this iPhone", "The server could not be reached. The old sign-in ends there by itself after 90 days.")
    }
  }
  dropKeys()
  fm.remove(FILE)
}

async function menu() {
  let fresh = false
  while (true) {
    let state = loadState()
    if (state && readKeys() && !fresh) {
      await trySync(state.accountId, true)
      state = loadState()
    }
    if (!state || !readKeys() || state.problem?.kind === "sign-in") {
      if (!(await signIn(state))) return
      state = loadState()
      if (state.dirty.length) await trySync(state.accountId, false)
      state = loadState()
    }
    fresh = true
    const a = new Alert()
    a.title = "Streak widget"
    a.message = [
      `Signed in as ${state.email}`,
      state.problem ? `Not synced: ${state.problem.message}` : "Synced",
      state.dirty.length ? changes(state.dirty.length) : "",
      "\nIf tapping the widget opens this menu, set When Interacting to Run Script in Edit Widget.",
    ].filter(Boolean).join("\n")
    a.addAction("Preview")
    a.addAction("Sync now")
    a.addDestructiveAction("Sign out")
    a.addCancelAction("Close")
    const pick = await a.presentAlert()
    if (pick === 0) {
      const names = Object.keys(LAYOUTS)
      const p = new Alert()
      p.title = "Preview a layout"
      names.forEach(n => p.addAction(n))
      p.addCancelAction("Back")
      const n = await p.presentSheet()
      if (n >= 0) {
        layout = names[n]
        await draw("medium").presentMedium()
      }
    } else if (pick === 1) fresh = false
    else if (pick === 2) return signOut(state)
    else return
  }
}

// ---------- The widget ----------

const DAY = 86400000

function draw(family) {
  const now = new Date()
  let state
  try {
    state = loadState()
  } catch (e) {
    return message(family, "One moment", "The saved habits can't be read right now. Unlock your iPhone and wait for the next refresh.")
  }
  if (!state) return message(family, "Sign in", "Open Scriptable and run this script once to sign in.")
  const unsent = state.dirty.length ? ` Your ${changes(state.dirty.length)} will be kept.` : ""
  if (state.problem?.kind === "sign-in") return message(family, "Sign in again", `Open Scriptable and run this script.${unsent}`)
  if (state.problem && now.getTime() - state.syncedAt > 3 * DAY) return message(family, "Not synced", `No sync for 3 days. Open Scriptable and run this script.${unsent}`)
  prepare(state, now)
  if (allPaused) return message(family, "All paused", "Resume a habit at habit.datmai.net and it will show up here.")
  if (!total) return message(family, "Add a habit", "Add your first habit at habit.datmai.net and it will show up here.")

  const w = family.startsWith("accessory") ? lock(family) : LAYOUTS[layout](family)
  // iOS picks the real time. Ask for 30 minutes, or sooner when the evening or a new day starts.
  const at = (day, hour, minute) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, hour, minute)
  w.refreshAfterDate = [new Date(now.getTime() + 30 * 60000), at(0, 18, 0), at(1, 0, 1)].filter(d => d > now).sort((a, b) => a - b)[0]
  return w
}

async function runWidget() {
  let state = null
  try {
    state = loadState()
  } catch (e) {
    // draw() explains it.
  }
  if (state) {
    const action = args.widgetAction
    if (action && action.id) {
      const [sid, date, want] = String(action.id).split("|")
      // Saved on the phone first, then sent.
      update(state.accountId, s => applyTap(s, sid, date, want, new Date(), UUID.string().toLowerCase()))
    }
    if (state.problem?.kind !== "sign-in") await trySync(state.accountId, !action)
  }
  return draw(config.widgetFamily || "medium")
}

if (config.runsInApp && !args.widgetAction) await menu()
else Script.setWidget(await runWidget())
Script.complete()
