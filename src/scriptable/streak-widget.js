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
  "dawn": {
    display: "instrument",
    light: { bg: ["#cfdcff","#e6ebff","#fff1e6"], text: "#1b2142", textMuted: "#667099", accent: "#ff7a45", accentText: "#ffffff", ring: "#9da8ca", track: "#e2e5ee", panel: "#f7f7fc", risk: "#b8431a" },
    dark: { bg: ["#141a3a","#241f4a","#4a2f45"], text: "#f3eefc", textMuted: "#b4b3d8", accent: "#ff7a45", accentText: "#1a0f08", ring: "#8f93c4", track: "#3a3f6e", panel: "#262a52", risk: "#ff8f6b" },
  },
  "high-contrast": {
    display: "system",
    light: { bg: ["#ffffff"], text: "#000000", textMuted: "#1f1f1f", accent: "#a32e00", accentText: "#ffffff", ring: "#000000", track: "#e0e0e0", panel: "#ffffff", risk: "#0b3d91" },
    dark: { bg: ["#000000"], text: "#ffffff", textMuted: "#e6e6e6", accent: "#ffb000", accentText: "#000000", ring: "#ffffff", track: "#333333", panel: "#0a0a0a", risk: "#7fb3ff" },
  },
  "sunrise": {
    display: "instrument",
    light: { bg: ["#cfdcff","#e6ebff","#fff1e6"], text: "#1b2142", textMuted: "#667099", accent: "#ff7a45", accentText: "#ffffff", ring: "#9da8ca", track: "#e2e5ee", panel: "#f7f7fc", risk: "#b8431a" },
  },
  "neon": {
    display: "system",
    light: { bg: ["#0a0014","#1a0536","#001a33"], text: "#f4f0ff", textMuted: "#a999d1", accent: "#00f5d4", accentText: "#05101a", ring: "#735cae", track: "#2a1650", panel: "#170a2b", risk: "#fee440" },
  },
  "matcha": {
    display: "georgia",
    light: { bg: ["#dfe9c9","#eef3dd","#faf6e6"], text: "#24331a", textMuted: "#5d6950", accent: "#4f7a28", accentText: "#ffffff", ring: "#7a8568", track: "#e1e8cf", panel: "#fbfaf0", risk: "#b5532f" },
  },
  "aurora": {
    display: "system",
    light: { bg: ["#04141f","#0b2a3a","#2b1650"], text: "#e6fbff", textMuted: "#8fb8c7", accent: "#7cf2c1", accentText: "#03140e", ring: "#4c7787", track: "#17384a", panel: "#0e2433", risk: "#ff8fa3" },
  },
  "bubblegum": {
    display: "georgia",
    light: { bg: ["#ffd1e8","#ffe6f3","#d9f7f3"], text: "#4a1536", textMuted: "#8c4d71", accent: "#d0337e", accentText: "#ffffff", ring: "#9f708a", track: "#f6d6e6", panel: "#fff5fa", risk: "#2a49c9" },
  },
  "ink": {
    display: "georgia",
    light: { bg: ["#f1efe8","#f1efe8","#f1efe8"], text: "#111111", textMuted: "#555555", accent: "#e11d1d", accentText: "#ffffff", ring: "#111111", track: "#ddd9cc", panel: "#ffffff", risk: "#1d4ed8" },
  },
  "tinder": {
    display: "instrument",
    light: { bg: ["#fff7f4","#ffe8e0","#ffd4c8"], text: "#2a1418", textMuted: "#6e454c", accent: "#c4184a", accentText: "#ffffff", ring: "#9a4a58", track: "#f3ddd8", panel: "#ffffff", risk: "#9a3412" },
  },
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
  "0": [92, "M46,2 L46,2 Q34,2,26,-8 Q17,-18,12,-35 Q7,-51,7,-72 L7,-72 Q7,-93,12,-110 Q17,-126,26,-136 Q34,-146,46,-146 L46,-146 Q58,-146,66,-136 Q75,-126,80,-110 Q85,-93,85,-72 L85,-72 Q85,-51,80,-35 Q75,-18,66,-8 Q58,2,46,2 M46,-4 L46,-4 Q59,-4,65,-21 Q70,-38,70,-72 L70,-72 Q70,-107,65,-124 Q59,-141,46,-141 L46,-141 Q33,-141,28,-124 Q22,-107,22,-72 L22,-72 Q22,-38,28,-21 Q33,-4,46,-4"],
  "1": [50, "M45,0 L4,0 Q1,0,1,-2 L1,-2 Q1,-4,4,-5 L4,-5 L11,-5 Q16,-6,17,-7 Q19,-9,19,-13 L19,-13 L19,-132 Q19,-135,17,-136 Q15,-138,12,-137 L12,-137 L5,-136 Q1,-136,1,-139 L1,-139 Q1,-141,4,-142 L4,-142 Q15,-144,20,-145 Q25,-147,27,-147 L27,-147 Q31,-147,31,-143 L31,-143 L31,-13 Q31,-9,33,-7 Q34,-6,39,-5 L39,-5 L45,-5 Q48,-4,48,-2 L48,-2 Q48,0,45,0 L45,0"],
  "2": [81, "M68,0 L8,0 Q4,0,4,-3 L4,-3 Q4,-4,5,-6 L5,-6 L29,-43 Q44,-66,51,-82 Q58,-99,58,-112 L58,-112 Q58,-125,53,-131 Q48,-138,38,-138 L38,-138 Q28,-138,21,-131 Q13,-125,11,-110 L11,-110 Q10,-107,8,-107 L8,-107 Q5,-107,5,-111 L5,-111 Q6,-124,12,-132 Q17,-139,25,-143 Q33,-146,41,-146 L41,-146 Q55,-146,64,-138 Q72,-129,72,-115 L72,-115 Q72,-104,67,-93 Q62,-82,54,-69 Q45,-57,34,-40 L34,-40 L19,-16 Q18,-15,19,-13 Q20,-12,22,-12 L22,-12 L43,-12 Q51,-12,56,-14 Q61,-15,64,-20 Q67,-25,68,-34 L68,-34 L70,-43 Q71,-46,73,-46 L73,-46 Q76,-46,76,-42 L76,-42 L73,-5 Q73,0,68,0 L68,0"],
  "3": [74, "M27,2 L27,2 Q17,2,10,-2 Q4,-6,4,-12 L4,-12 Q4,-15,6,-17 Q8,-19,11,-19 L11,-19 Q15,-19,16,-17 Q17,-14,18,-11 Q19,-8,21,-6 Q23,-4,28,-4 L28,-4 Q40,-4,47,-14 Q54,-25,54,-42 L54,-42 Q54,-81,32,-81 L32,-81 Q24,-81,18,-77 L18,-77 Q15,-75,13,-77 L13,-77 Q12,-79,15,-81 L15,-81 L29,-95 Q38,-103,42,-110 Q46,-117,46,-124 L46,-124 Q46,-131,43,-135 Q40,-139,34,-139 L34,-139 Q26,-139,21,-134 Q16,-128,14,-118 L14,-118 Q14,-115,11,-115 L11,-115 Q8,-115,9,-119 L9,-119 Q10,-131,18,-139 Q26,-146,38,-146 L38,-146 Q48,-146,54,-140 Q60,-135,60,-126 L60,-126 Q60,-110,34,-92 L34,-92 L29,-89 Q29,-88,29,-88 Q29,-87,30,-87 L30,-87 Q34,-88,37,-88 L37,-88 Q46,-88,53,-83 Q60,-78,64,-68 Q68,-59,68,-47 L68,-47 Q68,-38,65,-29 Q61,-20,56,-13 Q50,-6,42,-2 Q35,2,27,2"],
  "4": [79, "M73,0 L34,0 Q31,0,31,-2 L31,-2 Q31,-4,34,-5 L34,-5 L42,-6 Q46,-6,48,-8 Q49,-9,49,-13 L49,-13 L49,-39 Q49,-42,46,-42 L46,-42 L6,-42 Q2,-42,2,-45 L2,-45 Q2,-46,3,-47 Q3,-49,4,-50 L4,-50 L52,-142 Q53,-144,55,-144 L55,-144 L59,-144 Q63,-144,61,-141 L61,-141 L13,-56 Q11,-53,14,-53 L14,-53 L46,-53 Q49,-53,49,-56 L49,-56 L49,-95 Q49,-97,51,-98 L51,-98 L58,-103 Q60,-103,61,-103 Q62,-102,62,-101 L62,-101 L62,-56 Q62,-53,65,-53 L65,-53 L73,-53 Q76,-53,76,-51 L76,-51 L76,-44 Q76,-42,73,-42 L73,-42 L65,-42 Q62,-42,62,-39 L62,-39 L62,-13 Q62,-9,63,-8 Q64,-6,69,-5 L69,-5 L73,-5 Q76,-4,76,-2 L76,-2 Q76,0,73,0 L73,0"],
  "5": [76, "M26,2 L26,2 Q21,2,15,0 Q10,-1,6,-5 Q2,-8,2,-12 L2,-12 Q2,-15,4,-17 Q6,-19,9,-19 L9,-19 Q12,-19,14,-17 Q15,-14,16,-11 Q17,-8,20,-6 Q23,-4,29,-4 L29,-4 Q35,-4,41,-7 Q47,-11,51,-19 Q55,-28,55,-42 L55,-42 Q55,-61,46,-71 Q37,-81,16,-83 L16,-83 Q13,-83,13,-86 L13,-86 L24,-141 Q25,-144,27,-144 L27,-144 L58,-144 Q62,-144,63,-145 Q65,-147,66,-148 Q67,-149,68,-149 L68,-149 Q70,-149,70,-148 Q71,-146,70,-145 L70,-145 L67,-134 Q67,-132,64,-132 L64,-132 L31,-132 Q29,-132,28,-129 L28,-129 L22,-99 Q22,-96,25,-96 L25,-96 Q41,-94,51,-87 Q60,-80,65,-69 Q70,-58,70,-46 L70,-46 Q70,-31,63,-20 Q57,-9,47,-4 Q37,2,26,2"],
  "6": [81, "M41,2 L41,2 Q31,2,24,-5 Q16,-12,12,-24 Q7,-36,7,-52 L7,-52 Q7,-69,12,-84 Q17,-100,25,-112 Q33,-125,45,-134 Q56,-143,68,-146 L68,-146 Q70,-146,71,-145 Q72,-145,72,-143 L72,-143 Q72,-141,70,-141 L70,-141 Q52,-135,42,-122 Q31,-109,26,-88 L26,-88 Q25,-87,26,-86 Q27,-86,28,-87 L28,-87 Q34,-91,42,-91 L42,-91 Q52,-91,59,-85 Q67,-79,71,-69 Q75,-59,75,-46 L75,-46 Q75,-33,71,-22 Q66,-11,58,-5 Q51,2,41,2 M41,-4 L41,-4 Q51,-4,56,-14 Q61,-24,61,-45 L61,-45 Q61,-66,56,-76 Q52,-86,42,-86 L42,-86 Q20,-86,20,-44 L20,-44 Q20,-4,41,-4"],
  "7": [73, "M25,0 L20,0 Q17,0,18,-3 L18,-3 L62,-129 Q63,-132,60,-132 L60,-132 L16,-132 Q12,-132,11,-131 Q9,-130,8,-128 Q7,-127,6,-127 L6,-127 Q4,-127,4,-128 Q3,-130,4,-131 L4,-131 L7,-142 Q7,-144,10,-144 L10,-144 L69,-144 Q72,-144,72,-142 L72,-142 Q72,-140,70,-135 L70,-135 L28,-2 Q27,0,25,0 L25,0"],
  "8": [87, "M43,2 L43,2 Q31,2,23,-3 Q15,-9,10,-17 Q6,-25,6,-34 L6,-34 Q6,-47,13,-56 Q20,-66,32,-73 L32,-73 Q34,-74,34,-74 Q34,-75,33,-76 L33,-76 Q21,-84,16,-93 Q11,-103,11,-113 L11,-113 Q11,-123,16,-130 Q20,-138,28,-142 Q36,-146,46,-146 L46,-146 Q55,-146,62,-142 Q69,-138,73,-131 Q78,-124,78,-115 L78,-115 Q78,-104,71,-95 Q65,-86,54,-81 L54,-81 Q53,-80,53,-79 Q53,-78,54,-77 L54,-77 Q69,-68,75,-58 Q81,-49,81,-37 L81,-37 Q81,-26,76,-17 Q71,-8,62,-3 Q54,2,43,2 M45,-83 L45,-83 Q48,-81,50,-83 L50,-83 Q58,-89,62,-97 Q66,-105,66,-115 L66,-115 Q66,-127,61,-134 Q56,-141,45,-141 L45,-141 Q35,-141,29,-134 Q22,-128,22,-118 L22,-118 Q22,-112,24,-106 Q26,-100,31,-95 Q36,-89,45,-83 M43,-4 L43,-4 Q55,-4,62,-11 Q69,-18,69,-30 L69,-30 Q69,-40,66,-48 Q62,-55,56,-60 Q49,-66,41,-71 L41,-71 Q39,-72,36,-71 L36,-71 Q18,-58,18,-34 L18,-34 Q18,-26,20,-19 Q23,-12,28,-8 Q34,-4,43,-4"],
  "9": [80, "M18,2 L18,2 Q16,2,15,1 Q14,0,14,-1 L14,-1 Q14,-3,16,-4 L16,-4 Q32,-9,42,-23 Q52,-37,56,-60 L56,-60 Q56,-62,55,-62 Q54,-63,53,-62 L53,-62 Q47,-57,38,-57 L38,-57 Q29,-57,21,-63 Q14,-69,10,-78 Q5,-88,5,-100 L5,-100 Q5,-113,10,-123 Q14,-133,22,-140 Q30,-146,39,-146 L39,-146 Q49,-146,57,-139 Q65,-132,69,-120 Q73,-108,73,-92 L73,-92 Q73,-67,66,-47 Q58,-28,46,-15 Q33,-3,18,2 M20,-101 L20,-101 Q20,-62,38,-62 L38,-62 Q48,-62,54,-73 Q59,-83,59,-103 L59,-103 Q59,-121,54,-131 Q49,-141,39,-141 L39,-141 Q20,-141,20,-101"],
  "A": [91, "M27,0 L-1,0 Q-4,0,-4,-2 L-4,-2 Q-4,-4,-1,-5 L-1,-5 L2,-5 Q6,-6,8,-9 Q10,-12,12,-18 L12,-18 L43,-143 Q43,-145,44,-145 Q45,-146,46,-146 L46,-146 Q47,-146,48,-145 Q48,-145,49,-143 L49,-143 L80,-16 Q82,-10,84,-8 Q85,-6,89,-5 L89,-5 L92,-5 Q95,-4,95,-2 L95,-2 Q95,0,92,0 L92,0 L58,0 Q55,0,55,-2 L55,-2 Q55,-4,58,-5 L58,-5 L62,-5 Q66,-5,67,-7 Q67,-9,66,-13 L66,-13 L59,-44 Q58,-50,52,-50 L52,-50 L31,-50 Q26,-50,25,-44 L25,-44 L18,-18 Q15,-6,24,-5 L24,-5 L27,-5 Q30,-4,30,-2 L30,-2 Q30,0,27,0 L27,0 M31,-56 L31,-56 L53,-56 Q56,-56,55,-59 L55,-59 L42,-113 L41,-113 L28,-59 Q27,-56,31,-56"],
  "B": [96, "M48,0 L7,0 Q4,0,4,-2 L4,-2 Q4,-4,6,-5 L6,-5 L11,-5 Q15,-6,17,-8 Q18,-9,18,-13 L18,-13 L18,-131 Q18,-135,17,-136 Q15,-138,11,-139 L11,-139 L6,-139 Q4,-140,4,-142 L4,-142 Q4,-144,7,-144 L7,-144 L47,-144 Q57,-144,65,-140 Q73,-136,78,-128 Q82,-121,82,-112 L82,-112 Q82,-103,77,-95 Q71,-88,61,-82 L61,-82 Q60,-82,60,-81 Q60,-80,62,-79 L62,-79 Q75,-75,83,-65 Q90,-55,90,-41 L90,-41 Q90,-29,85,-20 Q79,-10,70,-5 Q60,0,48,0 L48,0 M43,-82 L43,-82 Q53,-82,60,-90 Q67,-99,67,-111 L67,-111 Q67,-124,61,-131 Q54,-139,43,-139 L43,-139 Q32,-139,32,-131 L32,-131 L32,-93 Q32,-87,35,-85 Q37,-82,43,-82 M46,-5 L46,-5 Q59,-5,67,-15 Q75,-25,75,-41 L75,-41 Q75,-58,67,-68 Q58,-77,44,-77 L44,-77 Q32,-77,32,-67 L32,-67 L32,-19 Q32,-5,46,-5"],
  "C": [96, "M57,2 L57,2 Q42,2,31,-7 Q20,-17,14,-33 Q8,-50,8,-73 L8,-73 Q8,-95,15,-111 Q21,-128,33,-137 Q44,-146,58,-146 L58,-146 Q66,-146,72,-144 Q78,-143,83,-141 L83,-141 Q86,-139,86,-136 L86,-136 L86,-106 Q86,-103,84,-103 L84,-103 Q82,-103,81,-105 L81,-105 L79,-113 Q75,-128,69,-134 Q64,-140,56,-140 L56,-140 Q42,-140,33,-123 Q24,-106,24,-73 L24,-73 Q24,-50,28,-35 Q33,-20,41,-12 Q48,-4,56,-4 L56,-4 Q65,-4,71,-10 Q76,-15,80,-31 L80,-31 L83,-41 Q83,-44,86,-44 L86,-44 Q88,-43,88,-40 L88,-40 L87,-8 Q87,-5,85,-4 L85,-4 Q80,-1,73,0 Q67,2,57,2"],
  "D": [106, "M45,0 L7,0 Q4,0,4,-2 L4,-2 Q4,-4,6,-5 L6,-5 L11,-5 Q18,-7,18,-13 L18,-13 L18,-131 Q18,-135,17,-136 Q15,-138,11,-139 L11,-139 L6,-139 Q4,-140,4,-142 L4,-142 Q4,-144,7,-144 L7,-144 L47,-144 Q63,-144,74,-135 Q86,-126,92,-109 Q98,-93,98,-71 L98,-71 Q98,-50,92,-34 Q85,-18,73,-9 Q61,0,45,0 L45,0 M46,-5 L46,-5 Q64,-5,73,-22 Q82,-39,82,-71 L82,-71 Q82,-103,74,-121 Q65,-139,47,-139 L47,-139 Q32,-139,32,-124 L32,-124 L32,-20 Q32,-12,35,-8 Q39,-5,46,-5"],
  "E": [91, "M77,0 L7,0 Q4,0,4,-2 L4,-2 Q4,-4,6,-5 L6,-5 L11,-5 Q15,-6,17,-8 Q18,-9,18,-13 L18,-13 L18,-131 Q18,-135,17,-136 Q15,-138,11,-139 L11,-139 L6,-139 Q4,-140,4,-142 L4,-142 Q4,-144,7,-144 L7,-144 L74,-144 Q79,-144,79,-139 L79,-139 L81,-106 Q81,-103,78,-103 L78,-103 Q76,-103,75,-105 L75,-105 L74,-113 Q72,-126,65,-133 Q58,-139,46,-139 L46,-139 Q38,-139,35,-137 Q32,-134,32,-129 L32,-129 L32,-80 Q32,-78,35,-78 L35,-78 L45,-78 Q54,-78,56,-87 L56,-87 L58,-97 Q58,-100,61,-100 L61,-100 Q63,-99,63,-96 L63,-96 L63,-51 Q63,-48,61,-48 L61,-48 Q58,-47,58,-50 L58,-50 L56,-60 Q54,-67,52,-69 Q49,-72,45,-72 L45,-72 L35,-72 Q32,-72,32,-69 L32,-69 L32,-19 Q32,-11,36,-8 Q39,-5,49,-5 L49,-5 Q59,-5,66,-10 Q73,-15,76,-29 L76,-29 L79,-41 Q79,-44,82,-44 L82,-44 Q84,-44,84,-40 L84,-40 L82,-5 Q82,0,77,0 L77,0"],
  "F": [82, "M47,0 L7,0 Q4,0,4,-2 L4,-2 Q4,-4,6,-5 L6,-5 L11,-5 Q15,-6,17,-8 Q18,-9,18,-13 L18,-13 L18,-131 Q18,-135,17,-136 Q15,-138,11,-139 L11,-139 L6,-139 Q4,-140,4,-142 L4,-142 Q4,-144,7,-144 L7,-144 L71,-144 Q76,-144,76,-139 L76,-139 L78,-106 Q78,-103,75,-103 L75,-103 Q73,-103,72,-105 L72,-105 L71,-112 Q70,-122,66,-128 Q62,-134,57,-136 Q52,-139,47,-139 L47,-139 Q38,-139,35,-136 Q32,-133,32,-128 L32,-128 L32,-80 Q32,-78,35,-78 L35,-78 L42,-78 Q51,-78,53,-87 L53,-87 L55,-97 Q55,-100,58,-100 L58,-100 Q60,-100,60,-96 L60,-96 L60,-51 Q60,-48,58,-48 L58,-48 Q55,-48,55,-50 L55,-50 L53,-60 Q51,-67,49,-69 Q46,-72,42,-72 L42,-72 L35,-72 Q32,-72,32,-69 L32,-69 L32,-14 Q32,-10,33,-8 Q35,-7,39,-6 L39,-6 L48,-5 Q50,-4,50,-2 L50,-2 Q50,0,47,0 L47,0"],
  "G": [104, "M58,2 L58,2 Q42,2,31,-7 Q20,-17,14,-33 Q8,-50,8,-73 L8,-73 Q8,-95,15,-111 Q22,-128,34,-137 Q45,-146,61,-146 L61,-146 Q69,-146,75,-144 Q81,-143,86,-141 L86,-141 Q89,-139,89,-136 L89,-136 L89,-106 Q89,-103,87,-103 L87,-103 Q85,-103,84,-105 L84,-105 L83,-111 Q78,-128,73,-134 Q67,-140,57,-140 L57,-140 Q43,-140,33,-123 Q24,-106,24,-73 L24,-73 Q24,-39,33,-21 Q43,-4,58,-4 L58,-4 Q66,-4,71,-7 Q75,-11,75,-21 L75,-21 L75,-64 Q75,-69,74,-70 Q72,-72,68,-72 L68,-72 L60,-73 Q58,-73,58,-75 L58,-75 Q58,-78,61,-78 L61,-78 L97,-78 Q100,-78,100,-75 L100,-75 Q100,-73,98,-73 L98,-73 L95,-73 Q91,-72,90,-70 Q89,-68,89,-64 L89,-64 L89,-10 Q89,-8,88,-6 Q87,-5,84,-4 L84,-4 Q79,-1,73,0 Q66,2,58,2"],
  "H": [109, "M43,0 L7,0 Q4,0,4,-2 L4,-2 Q4,-4,6,-5 L6,-5 L11,-5 Q15,-6,17,-8 Q18,-9,18,-13 L18,-13 L18,-131 Q18,-135,17,-136 Q15,-138,11,-139 L11,-139 L6,-139 Q4,-140,4,-142 L4,-142 Q4,-144,7,-144 L7,-144 L43,-144 Q46,-144,46,-142 L46,-142 Q46,-140,44,-139 L44,-139 L39,-139 Q35,-138,33,-136 Q32,-135,32,-131 L32,-131 L32,-80 Q32,-78,35,-78 L35,-78 L74,-78 Q77,-78,77,-80 L77,-80 L77,-131 Q77,-135,76,-136 Q75,-138,70,-139 L70,-139 L65,-139 Q63,-140,63,-142 L63,-142 Q63,-144,66,-144 L66,-144 L102,-144 Q105,-144,105,-142 L105,-142 Q105,-140,103,-139 L103,-139 L98,-139 Q94,-138,93,-136 Q91,-135,91,-131 L91,-131 L91,-13 Q91,-9,93,-8 Q94,-6,98,-5 L98,-5 L103,-5 Q105,-4,105,-2 L105,-2 Q105,0,102,0 L102,0 L66,0 Q63,0,63,-2 L63,-2 Q63,-4,65,-5 L65,-5 L70,-5 Q75,-6,76,-8 Q77,-9,77,-13 L77,-13 L77,-69 Q77,-72,74,-72 L74,-72 L35,-72 Q32,-72,32,-69 L32,-69 L32,-13 Q32,-9,33,-8 Q35,-6,39,-5 L39,-5 L44,-5 Q46,-4,46,-2 L46,-2 Q46,0,43,0 L43,0"],
  "I": [50, "M43,0 L7,0 Q4,0,4,-2 L4,-2 Q4,-4,6,-5 L6,-5 L11,-5 Q15,-6,17,-8 Q18,-9,18,-13 L18,-13 L18,-131 Q18,-135,17,-136 Q15,-138,11,-139 L11,-139 L6,-139 Q4,-140,4,-142 L4,-142 Q4,-144,7,-144 L7,-144 L43,-144 Q46,-144,46,-142 L46,-142 Q46,-140,43,-139 L43,-139 L39,-139 Q35,-138,33,-136 Q32,-135,32,-131 L32,-131 L32,-13 Q32,-9,33,-8 Q35,-6,39,-5 L39,-5 L43,-5 Q46,-4,46,-2 L46,-2 Q46,0,43,0 L43,0"],
  "J": [50, "M3,43 L3,43 Q-3,43,-7,40 Q-11,36,-11,31 L-11,31 Q-11,27,-9,24 Q-7,22,-3,22 L-3,22 Q0,22,2,24 Q3,26,4,28 Q5,31,6,33 Q7,35,10,35 L10,35 Q14,35,16,31 Q18,26,18,18 L18,18 L18,-131 Q18,-135,17,-136 Q15,-138,11,-139 L11,-139 L6,-139 Q4,-140,4,-142 L4,-142 Q4,-144,7,-144 L7,-144 L43,-144 Q46,-144,46,-142 L46,-142 Q46,-140,43,-139 L43,-139 L39,-139 Q35,-138,33,-136 Q32,-135,32,-131 L32,-131 L32,-9 Q32,15,24,29 Q16,43,3,43"],
  "K": [99, "M43,0 L7,0 Q4,0,4,-2 L4,-2 Q4,-4,6,-5 L6,-5 L11,-5 Q15,-6,17,-8 Q18,-9,18,-13 L18,-13 L18,-131 Q18,-135,17,-136 Q15,-138,11,-139 L11,-139 L6,-139 Q4,-140,4,-142 L4,-142 Q4,-144,7,-144 L7,-144 L43,-144 Q46,-144,46,-142 L46,-142 Q46,-140,44,-139 L44,-139 L39,-139 Q35,-138,33,-136 Q32,-135,32,-131 L32,-131 L32,-77 Q32,-75,33,-74 Q34,-74,35,-76 L35,-76 L68,-127 Q75,-137,67,-139 L67,-139 L62,-139 Q60,-140,60,-142 L60,-142 Q60,-144,63,-144 L63,-144 L97,-144 Q99,-144,99,-142 L99,-142 Q99,-140,97,-139 L97,-139 L93,-139 Q87,-138,83,-135 Q79,-132,74,-125 L74,-125 L51,-89 Q49,-86,51,-83 L51,-83 L89,-12 Q90,-9,92,-7 Q94,-6,96,-5 L96,-5 L101,-5 Q103,-4,103,-2 L103,-2 Q103,0,100,0 L100,0 L65,0 Q62,0,62,-2 L62,-2 Q62,-4,65,-5 L65,-5 L68,-5 Q76,-6,71,-15 L71,-15 L42,-70 Q42,-71,41,-71 Q40,-71,39,-70 L39,-70 L34,-63 Q33,-61,33,-59 Q32,-58,32,-55 L32,-55 L32,-13 Q32,-9,33,-8 Q35,-6,39,-5 L39,-5 L44,-5 Q46,-4,46,-2 L46,-2 Q46,0,43,0 L43,0"],
  "L": [83, "M71,0 L7,0 Q4,0,4,-2 L4,-2 Q4,-4,6,-5 L6,-5 L11,-5 Q15,-6,17,-8 Q18,-9,18,-13 L18,-13 L18,-131 Q18,-135,17,-136 Q15,-138,11,-139 L11,-139 L6,-139 Q4,-140,4,-142 L4,-142 Q4,-144,7,-144 L7,-144 L43,-144 Q46,-144,46,-142 L46,-142 Q46,-140,44,-139 L44,-139 L39,-139 Q35,-138,33,-136 Q32,-135,32,-131 L32,-131 L32,-19 Q32,-11,36,-8 Q40,-5,46,-5 L46,-5 Q51,-5,56,-7 Q61,-9,65,-14 Q69,-19,71,-30 L71,-30 L73,-43 Q74,-46,76,-46 L76,-46 Q79,-46,79,-42 L79,-42 L76,-5 Q76,0,71,0 L71,0"],
  "M": [133, "M63,-2 L63,-2 Q62,-2,61,-3 Q60,-3,60,-5 L60,-5 L30,-128 Q29,-129,28,-129 Q27,-129,27,-128 L27,-128 L23,-17 Q23,-12,25,-9 Q27,-6,32,-5 L32,-5 L35,-5 Q37,-4,37,-2 L37,-2 Q37,0,34,0 L34,0 L6,0 Q3,0,3,-2 L3,-2 Q3,-4,5,-5 L5,-5 L8,-5 Q13,-6,15,-9 Q17,-12,17,-17 L17,-17 L21,-131 Q21,-135,20,-136 Q19,-138,14,-139 L14,-139 L9,-139 Q7,-140,7,-142 L7,-142 Q7,-144,10,-144 L10,-144 L34,-144 Q40,-144,41,-138 L41,-138 L66,-38 Q66,-37,67,-37 Q68,-37,68,-38 L68,-38 L93,-139 Q94,-144,100,-144 L100,-144 L123,-144 Q126,-144,126,-142 L126,-142 Q126,-140,124,-139 L124,-139 L119,-139 Q115,-138,113,-136 Q112,-135,112,-131 L112,-131 L116,-13 Q116,-9,118,-8 Q119,-6,123,-5 L123,-5 L128,-5 Q130,-4,130,-2 L130,-2 Q130,0,127,0 L127,0 L91,0 Q88,0,88,-2 L88,-2 Q88,-4,91,-5 L91,-5 L95,-5 Q99,-6,101,-8 Q102,-9,102,-13 L102,-13 L99,-128 Q99,-129,98,-129 Q97,-129,96,-128 L96,-128 L66,-5 Q66,-3,65,-3 Q64,-2,63,-2"],
  "N": [108, "M86,2 L86,2 Q83,2,80,-3 L80,-3 L26,-121 Q26,-122,25,-122 Q24,-122,24,-120 L24,-120 L24,-17 Q24,-12,26,-9 Q28,-6,33,-5 L33,-5 L35,-5 Q38,-4,38,-2 L38,-2 Q38,0,35,0 L35,0 L6,0 Q3,0,3,-2 L3,-2 Q3,-4,6,-5 L6,-5 L8,-5 Q14,-6,16,-9 Q18,-12,18,-17 L18,-17 L18,-131 Q18,-135,16,-136 Q15,-138,10,-139 L10,-139 L6,-139 Q3,-140,3,-142 L3,-142 Q3,-144,6,-144 L6,-144 L28,-144 Q33,-144,35,-140 L35,-140 L82,-36 Q82,-35,83,-35 Q84,-35,84,-36 L84,-36 L84,-127 Q84,-133,82,-136 Q80,-138,76,-139 L76,-139 L73,-139 Q70,-140,70,-142 L70,-142 Q70,-144,73,-144 L73,-144 L102,-144 Q105,-144,105,-142 L105,-142 Q105,-140,102,-139 L102,-139 L100,-139 Q94,-138,92,-136 Q90,-133,90,-127 L90,-127 L90,-5 Q90,-1,89,0 Q88,2,86,2"],
  "O": [108, "M54,2 L54,2 Q44,2,36,-4 Q28,-10,21,-20 Q15,-30,12,-43 Q8,-57,8,-72 L8,-72 Q8,-88,12,-101 Q15,-115,21,-125 Q28,-135,36,-140 Q44,-146,54,-146 L54,-146 Q64,-146,72,-140 Q80,-135,87,-125 Q93,-115,97,-101 Q100,-88,100,-72 L100,-72 Q100,-57,97,-43 Q93,-30,87,-20 Q80,-10,72,-4 Q64,2,54,2 M54,-4 L54,-4 Q68,-4,76,-21 Q84,-38,84,-72 L84,-72 Q84,-107,76,-124 Q68,-141,54,-141 L54,-141 Q40,-141,32,-124 Q24,-107,24,-72 L24,-72 Q24,-38,32,-21 Q40,-4,54,-4"],
  "P": [93, "M47,0 L7,0 Q4,0,4,-2 L4,-2 Q4,-4,6,-5 L6,-5 L11,-5 Q15,-6,17,-8 Q18,-9,18,-13 L18,-13 L18,-131 Q18,-135,17,-136 Q15,-138,11,-139 L11,-139 L6,-139 Q4,-140,4,-142 L4,-142 Q4,-144,7,-144 L7,-144 L49,-144 Q60,-144,69,-139 Q78,-134,83,-125 Q88,-116,88,-104 L88,-104 Q88,-93,83,-84 Q78,-75,70,-70 Q61,-65,49,-65 L49,-65 L35,-65 Q32,-65,32,-62 L32,-62 L32,-14 Q32,-10,34,-8 Q35,-7,41,-6 L41,-6 L48,-5 Q50,-4,50,-2 L50,-2 Q50,0,47,0 L47,0 M32,-131 L32,-81 Q32,-70,45,-70 L45,-70 Q58,-70,66,-79 Q73,-89,73,-105 L73,-105 Q73,-121,66,-130 Q58,-139,44,-139 L44,-139 Q32,-139,32,-131 L32,-131"],
  "Q": [108, "M87,43 L87,43 Q81,43,74,41 Q67,38,62,32 Q57,26,55,14 L55,14 Q54,8,52,5 Q50,2,44,0 L44,0 Q34,-3,26,-13 Q17,-24,13,-39 Q8,-54,8,-72 L8,-72 Q8,-88,12,-101 Q15,-115,21,-125 Q28,-135,36,-140 Q44,-146,54,-146 L54,-146 Q64,-146,72,-140 Q80,-135,87,-125 Q93,-115,97,-101 Q100,-88,100,-72 L100,-72 Q100,-54,95,-38 Q90,-23,82,-13 Q73,-2,62,1 L62,1 Q61,1,61,2 Q61,3,62,3 L62,3 Q65,5,67,8 Q68,11,70,15 L70,15 Q73,26,79,32 Q85,37,91,37 L91,37 Q97,37,104,33 L104,33 Q105,32,107,32 Q108,33,108,34 L108,34 Q108,36,106,37 L106,37 Q103,40,99,41 Q94,43,87,43 M54,-4 L54,-4 Q68,-4,76,-21 Q84,-38,84,-72 L84,-72 Q84,-107,76,-124 Q68,-141,54,-141 L54,-141 Q40,-141,32,-124 Q24,-107,24,-72 L24,-72 Q24,-38,32,-21 Q40,-4,54,-4"],
  "R": [103, "M90,2 L90,2 Q73,2,68,-21 L68,-21 L63,-43 Q61,-54,58,-60 Q56,-65,51,-67 Q46,-69,38,-69 L38,-69 Q35,-69,34,-68 Q32,-66,32,-64 L32,-64 L32,-14 Q32,-10,34,-8 Q35,-7,41,-6 L41,-6 L48,-5 Q50,-4,50,-2 L50,-2 Q50,0,47,0 L47,0 L7,0 Q4,0,4,-2 L4,-2 Q4,-4,6,-5 L6,-5 L11,-5 Q15,-6,17,-8 Q18,-9,18,-13 L18,-13 L18,-131 Q18,-135,17,-136 Q15,-138,11,-139 L11,-139 L6,-139 Q4,-140,4,-142 L4,-142 Q4,-144,7,-144 L7,-144 L47,-144 Q59,-144,68,-139 Q78,-135,83,-127 Q88,-119,88,-108 L88,-108 Q88,-95,80,-85 Q73,-75,61,-71 L61,-71 Q60,-71,60,-70 Q60,-69,61,-68 L61,-68 Q67,-65,71,-60 Q75,-54,77,-45 L77,-45 L81,-25 Q83,-15,86,-10 Q89,-6,94,-6 L94,-6 Q96,-6,97,-6 Q98,-7,100,-8 L100,-8 Q102,-9,103,-9 Q105,-8,105,-7 L105,-7 Q105,-3,100,-1 Q96,2,90,2 M45,-74 L45,-74 Q59,-74,66,-83 Q73,-92,73,-108 L73,-108 Q73,-122,65,-131 Q57,-139,43,-139 L43,-139 Q32,-139,32,-131 L32,-131 L32,-85 Q32,-74,45,-74"],
  "S": [81, "M37,2 L37,2 Q33,2,28,1 Q23,0,19,-1 Q14,-2,12,-4 L12,-4 Q11,-4,10,-5 Q9,-6,9,-8 L9,-8 L8,-40 Q8,-44,11,-44 L11,-44 Q13,-44,14,-40 L14,-40 L16,-33 Q22,-4,41,-4 L41,-4 Q51,-4,57,-11 Q63,-17,63,-30 L63,-30 Q63,-41,57,-52 Q51,-62,37,-72 L37,-72 Q22,-82,16,-92 Q9,-102,9,-113 L9,-113 Q9,-128,19,-137 Q29,-146,45,-146 L45,-146 Q51,-146,57,-145 Q63,-143,66,-141 L66,-141 Q67,-140,68,-139 Q69,-138,69,-136 L69,-136 L69,-106 Q69,-103,67,-103 L67,-103 Q65,-103,64,-105 L64,-105 L63,-110 Q58,-126,54,-133 Q49,-140,40,-140 L40,-140 Q32,-140,27,-134 Q21,-129,21,-119 L21,-119 Q21,-110,27,-102 Q33,-94,47,-83 L47,-83 Q62,-71,69,-60 Q75,-48,75,-36 L75,-36 Q75,-24,70,-16 Q65,-8,57,-3 Q48,2,37,2"],
  "T": [92, "M69,0 L24,0 Q21,0,21,-2 L21,-2 Q21,-4,23,-5 L23,-5 L32,-6 Q36,-7,38,-8 Q39,-10,39,-14 L39,-14 L39,-134 Q39,-137,38,-138 Q37,-139,33,-139 L33,-139 Q25,-139,18,-133 Q11,-126,9,-112 L9,-112 L8,-105 Q7,-103,5,-103 L5,-103 Q2,-103,2,-106 L2,-106 L4,-142 Q5,-147,8,-147 L8,-147 Q9,-147,10,-146 Q12,-146,15,-145 Q17,-144,24,-144 L24,-144 L68,-144 Q75,-144,78,-145 Q81,-146,82,-146 Q83,-147,84,-147 L84,-147 Q88,-147,88,-142 L88,-142 L90,-106 Q90,-103,87,-103 L87,-103 Q85,-103,84,-105 L84,-105 L83,-112 Q81,-126,74,-133 Q67,-139,59,-139 L59,-139 Q56,-139,54,-138 Q53,-137,53,-134 L53,-134 L53,-14 Q53,-10,55,-8 Q56,-7,60,-6 L60,-6 L69,-5 Q72,-4,72,-2 L72,-2 Q72,0,69,0 L69,0"],
  "U": [107, "M55,2 L55,2 Q44,2,36,-3 Q28,-8,23,-17 Q18,-27,18,-38 L18,-38 L18,-131 Q18,-135,17,-136 Q16,-138,12,-139 L12,-139 L7,-139 Q4,-140,4,-142 L4,-142 Q4,-144,7,-144 L7,-144 L44,-144 Q47,-144,47,-142 L47,-142 Q47,-140,45,-139 L45,-139 L39,-139 Q35,-138,34,-136 Q33,-135,33,-131 L33,-131 L33,-38 Q33,-23,39,-15 Q46,-6,58,-6 L58,-6 Q71,-6,78,-15 Q84,-23,84,-38 L84,-38 L84,-127 Q84,-137,78,-139 L78,-139 L72,-139 Q70,-140,70,-142 L70,-142 Q70,-144,73,-144 L73,-144 L102,-144 Q105,-144,105,-142 L105,-142 Q105,-140,102,-139 L102,-139 L98,-139 Q91,-137,91,-127 L91,-127 L91,-38 Q91,-20,81,-9 Q71,2,55,2"],
  "V": [91, "M46,2 L46,2 Q45,2,44,1 Q43,1,43,-1 L43,-1 L11,-128 Q10,-134,8,-136 Q6,-138,2,-139 L2,-139 L-1,-139 Q-4,-140,-4,-142 L-4,-142 Q-4,-144,-1,-144 L-1,-144 L34,-144 Q36,-144,36,-142 L36,-142 Q36,-140,33,-139 L33,-139 L29,-139 Q26,-139,25,-137 Q24,-135,25,-131 L25,-131 L48,-34 Q49,-33,50,-33 Q50,-33,51,-34 L51,-34 L74,-126 Q76,-138,68,-139 L68,-139 L65,-139 Q61,-140,61,-142 L61,-142 Q61,-144,64,-144 L64,-144 L92,-144 Q95,-144,95,-142 L95,-142 Q95,-140,92,-139 L92,-139 L89,-139 Q85,-138,83,-135 Q81,-132,80,-126 L80,-126 L49,-1 Q48,1,48,1 Q47,2,46,2"],
  "W": [130, "M86,2 L86,2 Q86,2,85,1 Q84,1,84,-1 L84,-1 L68,-63 Q68,-65,67,-65 Q66,-65,66,-63 L66,-63 L48,-1 Q48,1,47,1 Q46,2,46,2 L46,2 Q45,2,44,1 Q43,1,43,-1 L43,-1 L11,-128 Q10,-134,8,-136 Q6,-138,2,-139 L2,-139 L-1,-139 Q-4,-140,-4,-142 L-4,-142 Q-4,-144,-1,-144 L-1,-144 L32,-144 Q34,-144,34,-142 L34,-142 Q34,-140,31,-139 L31,-139 L29,-139 Q26,-138,25,-137 Q24,-135,25,-131 L25,-131 L49,-33 Q49,-32,50,-32 Q51,-32,51,-33 L51,-33 L60,-66 Q62,-73,62,-80 Q62,-86,60,-94 L60,-94 L52,-128 Q51,-134,49,-136 Q48,-138,46,-139 L46,-139 L43,-139 Q40,-140,40,-142 L40,-142 Q40,-144,43,-144 L43,-144 L70,-144 Q73,-144,73,-142 L73,-142 Q73,-140,70,-139 L70,-139 L68,-139 Q65,-139,65,-137 Q64,-135,65,-131 L65,-131 L72,-102 Q73,-101,74,-101 Q74,-101,75,-102 L75,-102 L82,-126 Q84,-134,84,-136 Q83,-139,81,-139 L81,-139 L79,-139 Q76,-140,76,-142 L76,-142 Q76,-144,79,-144 L79,-144 L98,-144 Q101,-144,101,-142 L101,-142 Q101,-140,98,-139 L98,-139 L96,-139 Q93,-139,92,-136 Q90,-133,88,-126 L88,-126 L80,-100 Q78,-93,78,-86 Q78,-80,80,-72 L80,-72 L89,-34 Q89,-33,90,-33 Q91,-33,91,-34 L91,-34 L114,-126 Q117,-138,110,-139 L110,-139 L108,-139 Q105,-140,105,-142 L105,-142 Q105,-144,108,-144 L108,-144 L130,-144 Q134,-144,134,-142 L134,-142 Q134,-140,130,-139 L130,-139 L128,-139 Q126,-139,124,-136 Q122,-133,120,-126 L120,-126 L89,-1 Q89,1,88,1 Q87,2,86,2"],
  "X": [109, "M40,0 L8,0 Q6,0,5,-1 Q4,-2,4,-2 L4,-2 Q4,-4,7,-5 L7,-5 L10,-6 Q17,-7,20,-9 Q24,-12,27,-18 L27,-18 L47,-66 Q48,-68,48,-70 Q48,-73,47,-75 L47,-75 L22,-131 Q20,-135,18,-137 Q15,-138,13,-139 L13,-139 L9,-139 Q6,-140,6,-142 L6,-142 Q6,-144,9,-144 L9,-144 L44,-144 Q48,-144,48,-142 L48,-142 Q48,-140,45,-139 L45,-139 L41,-139 Q37,-138,36,-136 Q35,-135,37,-131 L37,-131 L56,-88 Q56,-86,58,-86 Q59,-86,59,-88 L59,-88 L77,-129 Q78,-133,78,-135 Q77,-137,74,-138 L74,-138 L68,-139 Q65,-140,65,-142 L65,-142 Q65,-144,68,-144 L68,-144 L99,-144 Q101,-144,102,-143 Q103,-143,103,-142 L103,-142 Q103,-140,100,-139 L100,-139 L96,-138 Q91,-138,88,-135 Q85,-132,82,-126 L82,-126 L63,-81 Q62,-79,62,-76 Q62,-74,63,-71 L63,-71 L89,-13 Q91,-9,94,-7 Q96,-6,98,-5 L98,-5 L102,-5 Q105,-4,105,-2 L105,-2 Q105,0,102,0 L102,0 L66,0 Q63,0,63,-2 L63,-2 Q63,-4,66,-5 L66,-5 L70,-5 Q73,-6,75,-8 Q76,-10,75,-13 L75,-13 L54,-59 Q53,-61,52,-61 Q51,-61,50,-59 L50,-59 L32,-15 Q30,-11,31,-9 Q32,-7,35,-6 L35,-6 L41,-5 Q44,-4,44,-2 L44,-2 Q44,0,40,0 L40,0"],
  "Y": [95, "M70,0 L25,0 Q22,0,22,-2 L22,-2 Q22,-4,25,-5 L25,-5 L34,-6 Q38,-7,39,-8 Q41,-10,41,-14 L41,-14 L41,-61 Q41,-65,39,-70 L39,-70 L9,-131 Q8,-135,6,-136 Q4,-138,1,-139 L1,-139 L-1,-139 Q-4,-140,-4,-142 L-4,-142 Q-4,-144,-1,-144 L-1,-144 L34,-144 Q36,-144,36,-142 L36,-142 Q36,-140,33,-139 L33,-139 L29,-139 Q26,-139,24,-137 Q23,-135,25,-131 L25,-131 L50,-78 Q50,-77,52,-77 Q53,-77,54,-78 L54,-78 L77,-126 Q80,-132,79,-135 Q77,-138,73,-139 L73,-139 L68,-139 Q65,-140,65,-142 L65,-142 Q65,-144,68,-144 L68,-144 L96,-144 Q99,-144,99,-142 L99,-142 Q99,-140,96,-139 L96,-139 L94,-139 Q91,-138,89,-136 Q87,-133,84,-126 L84,-126 L58,-74 Q56,-71,56,-68 Q55,-66,55,-63 L55,-63 L55,-14 Q55,-10,57,-8 Q58,-7,62,-6 L62,-6 L71,-5 Q73,-4,73,-2 L73,-2 Q73,0,70,0 L70,0"],
  "Z": [85, "M73,0 L8,0 Q5,0,4,-2 Q3,-3,4,-6 L4,-6 L62,-135 Q63,-138,60,-138 L60,-138 L40,-138 Q32,-138,26,-133 Q20,-129,16,-115 L16,-115 L13,-105 Q13,-103,10,-103 L10,-103 Q7,-103,8,-106 L8,-106 L11,-143 Q12,-148,15,-148 L15,-148 Q16,-148,17,-147 Q19,-146,22,-145 Q24,-144,31,-144 L31,-144 L75,-144 Q78,-144,79,-142 Q80,-141,79,-138 L79,-138 L21,-9 Q20,-6,23,-6 L23,-6 L45,-6 Q51,-6,56,-8 Q62,-9,66,-14 Q70,-19,72,-30 L72,-30 L75,-43 Q75,-46,78,-46 L78,-46 Q81,-46,80,-42 L80,-42 L78,-5 Q77,0,73,0 L73,0"],
  "a": [80, "M24,2 L24,2 Q16,2,10,-3 Q5,-9,5,-18 L5,-18 Q5,-26,10,-34 Q16,-42,25,-48 Q34,-54,46,-58 L46,-58 Q49,-59,49,-61 L49,-61 L49,-79 Q49,-89,46,-93 Q43,-97,38,-97 L38,-97 Q33,-97,29,-93 Q25,-88,23,-78 L23,-78 Q22,-71,19,-68 Q15,-65,12,-65 L12,-65 Q6,-65,6,-71 L6,-71 Q6,-77,10,-82 Q13,-88,18,-93 Q24,-98,30,-100 Q36,-103,43,-103 L43,-103 Q63,-103,63,-80 L63,-80 L63,-19 Q63,-11,67,-11 L67,-11 Q69,-11,72,-14 Q74,-18,74,-26 L74,-26 Q74,-29,76,-29 L76,-29 Q79,-29,79,-26 L79,-26 Q79,-11,74,-5 Q69,2,62,2 L62,2 Q57,2,55,-2 Q52,-6,51,-11 L51,-11 Q51,-13,49,-13 Q48,-14,46,-12 L46,-12 Q41,-5,36,-2 Q31,2,24,2 M29,-7 L29,-7 Q35,-7,39,-11 Q43,-15,46,-21 Q49,-27,49,-35 L49,-35 L49,-50 Q49,-53,45,-52 L45,-52 Q33,-47,26,-40 Q19,-32,19,-21 L19,-21 Q19,-7,29,-7"],
  "b": [89, "M41,2 L41,2 Q33,2,25,-3 L25,-3 Q21,-6,17,-2 L17,-2 Q15,0,14,1 Q13,2,12,2 L12,2 Q10,2,11,-1 L11,-1 Q12,-6,12,-13 Q12,-20,12,-32 L12,-32 L12,-128 Q12,-132,11,-133 Q10,-134,7,-135 L7,-135 L3,-135 Q1,-136,1,-138 L1,-138 Q1,-140,3,-140 L3,-140 Q9,-141,13,-143 Q16,-144,19,-146 L19,-146 Q22,-148,24,-148 L24,-148 Q26,-148,26,-145 L26,-145 L26,-95 Q26,-94,27,-93 Q29,-93,30,-94 L30,-94 Q39,-103,49,-103 L49,-103 Q58,-103,65,-97 Q72,-91,77,-80 Q81,-69,81,-55 L81,-55 Q81,-38,75,-25 Q70,-13,61,-5 Q52,2,41,2 M41,-3 L41,-3 Q52,-3,59,-16 Q66,-30,66,-52 L66,-52 Q66,-73,60,-83 Q54,-94,43,-94 L43,-94 Q36,-94,31,-89 Q26,-83,26,-73 L26,-73 L26,-23 Q26,-14,30,-8 Q34,-3,41,-3"],
  "c": [68, "M36,2 L36,2 Q27,2,20,-4 Q13,-10,9,-21 Q5,-32,5,-47 L5,-47 Q5,-64,10,-77 Q15,-89,24,-96 Q32,-103,43,-103 L43,-103 Q52,-103,58,-100 L58,-100 Q60,-98,60,-95 L60,-95 L60,-71 Q60,-68,58,-68 L58,-68 Q55,-68,55,-70 L55,-70 Q52,-81,49,-87 Q47,-93,44,-96 Q41,-98,38,-98 L38,-98 Q34,-98,30,-93 Q25,-89,22,-78 Q19,-68,19,-51 L19,-51 Q19,-30,25,-19 Q30,-8,39,-8 L39,-8 Q46,-8,51,-14 Q56,-20,59,-35 L59,-35 Q60,-37,61,-37 L61,-37 Q64,-37,63,-33 L63,-33 Q61,-19,57,-12 Q53,-4,48,-1 Q43,2,36,2"],
  "d": [91, "M36,2 L36,2 Q27,2,21,-4 Q14,-10,10,-21 Q6,-32,6,-47 L6,-47 Q6,-63,11,-76 Q16,-89,26,-96 Q35,-103,46,-103 L46,-103 Q49,-103,52,-103 Q55,-102,57,-101 L57,-101 Q61,-99,61,-102 L61,-102 L61,-128 Q61,-132,60,-133 Q58,-134,56,-135 L56,-135 L50,-135 Q48,-136,48,-138 L48,-138 Q48,-140,50,-140 L50,-140 Q57,-141,61,-143 Q65,-144,67,-146 L67,-146 Q70,-148,72,-148 L72,-148 Q74,-148,74,-145 L74,-145 L74,-19 Q74,-11,78,-11 L78,-11 Q81,-11,83,-14 Q85,-18,85,-26 L85,-26 Q85,-29,88,-29 L88,-29 Q90,-29,90,-26 L90,-26 Q90,-11,85,-5 Q80,2,74,2 L74,2 Q68,2,65,-2 Q62,-6,61,-11 L61,-11 Q61,-13,60,-13 Q59,-13,58,-12 L58,-12 Q52,-4,47,-1 Q43,2,36,2 M41,-7 L41,-7 Q46,-7,50,-11 Q55,-14,58,-20 Q61,-26,61,-34 L61,-34 L61,-79 Q61,-88,57,-93 Q52,-98,46,-98 L46,-98 Q35,-98,28,-85 Q21,-72,21,-49 L21,-49 Q21,-29,26,-18 Q31,-7,41,-7"],
  "e": [71, "M38,2 L38,2 Q29,2,21,-5 Q14,-11,9,-23 Q5,-34,5,-50 L5,-50 Q5,-66,9,-78 Q14,-90,22,-96 Q30,-103,40,-103 L40,-103 Q51,-103,59,-93 Q66,-84,66,-62 L66,-62 Q66,-55,61,-55 L61,-55 L23,-55 Q19,-55,19,-51 L19,-51 Q19,-30,25,-19 Q31,-8,41,-8 L41,-8 Q49,-8,53,-14 Q58,-19,61,-32 L61,-32 Q62,-34,64,-34 L64,-34 Q66,-34,66,-30 L66,-30 Q62,-12,55,-5 Q48,2,38,2 M22,-60 L22,-60 L43,-60 Q52,-60,52,-70 L52,-70 Q52,-83,49,-91 Q46,-98,39,-98 L39,-98 Q32,-98,26,-89 Q21,-80,19,-64 L19,-64 Q19,-60,22,-60"],
  "f": [58, "M17,-13 L17,-13 L17,-92 Q17,-96,12,-96 L12,-96 L8,-96 Q5,-96,5,-98 L5,-98 Q5,-100,8,-101 L8,-101 Q17,-102,17,-109 L17,-109 L17,-110 Q17,-120,20,-129 Q23,-138,29,-144 Q35,-150,44,-150 L44,-150 Q52,-150,57,-145 Q62,-140,62,-134 L62,-134 Q62,-130,61,-128 Q59,-126,55,-126 L55,-126 Q51,-126,50,-129 Q48,-132,47,-135 Q46,-138,45,-141 Q43,-143,39,-143 L39,-143 Q35,-143,33,-139 Q31,-134,31,-122 L31,-122 L31,-104 Q31,-102,33,-102 L33,-102 L50,-102 Q53,-102,53,-99 L53,-99 Q53,-96,50,-96 L50,-96 L33,-96 Q31,-96,31,-94 L31,-94 L31,-13 Q31,-9,32,-8 Q33,-6,37,-6 L37,-6 L48,-5 Q50,-4,50,-2 L50,-2 Q50,0,47,0 L47,0 L6,0 Q3,0,3,-2 L3,-2 Q3,-4,5,-5 L5,-5 L10,-5 Q14,-5,16,-7 Q17,-9,17,-13"],
  "g": [80, "M36,43 L36,43 Q20,43,12,37 Q3,31,3,22 L3,22 Q3,19,4,16 Q5,13,8,9 Q11,5,18,-1 L18,-1 Q21,-3,21,-5 Q21,-7,18,-8 L18,-8 Q11,-11,10,-15 Q8,-20,13,-24 L13,-24 L27,-37 Q30,-39,27,-40 L27,-40 Q19,-44,14,-52 Q9,-61,9,-70 L9,-70 Q9,-80,13,-87 Q17,-94,24,-99 Q31,-103,39,-103 L39,-103 Q44,-103,49,-102 L49,-102 Q51,-101,52,-103 L52,-103 Q54,-111,59,-115 Q64,-120,68,-120 L68,-120 Q73,-120,76,-117 Q79,-114,79,-110 L79,-110 Q79,-107,77,-105 Q75,-103,72,-103 L72,-103 Q69,-103,68,-104 Q67,-105,66,-106 Q65,-107,63,-107 L63,-107 Q58,-107,57,-102 L57,-102 Q56,-100,57,-98 Q57,-97,59,-95 L59,-95 Q64,-91,66,-84 Q69,-78,69,-70 L69,-70 Q69,-60,65,-52 Q61,-45,55,-40 Q48,-36,39,-36 L39,-36 Q36,-36,33,-34 Q31,-33,28,-30 L28,-30 L25,-26 Q22,-23,23,-20 Q24,-17,29,-17 L29,-17 L46,-17 Q60,-17,69,-10 Q77,-3,77,9 L77,9 Q77,19,71,27 Q66,34,57,39 Q47,43,36,43 M39,-41 L39,-41 Q46,-41,51,-49 Q55,-57,55,-70 L55,-70 Q55,-83,51,-91 Q46,-99,39,-99 L39,-99 Q32,-99,28,-91 Q24,-83,24,-70 L24,-70 Q24,-57,28,-49 Q32,-41,39,-41 M38,39 L38,39 Q45,39,51,35 Q57,32,61,27 Q64,21,64,14 L64,14 Q64,5,59,0 Q54,-5,44,-5 L44,-5 L39,-5 Q33,-5,30,-4 Q27,-3,24,0 L24,0 Q18,7,16,11 Q15,15,15,19 L15,19 Q15,28,21,33 Q27,39,38,39"],
  "h": [94, "M40,0 L5,0 Q3,0,3,-2 L3,-2 Q3,-4,5,-5 L5,-5 L8,-5 Q12,-6,14,-7 Q15,-9,15,-13 L15,-13 L15,-128 Q15,-132,14,-133 Q13,-134,10,-135 L10,-135 L6,-135 Q3,-136,3,-138 L3,-138 Q3,-140,6,-140 L6,-140 Q11,-141,15,-143 Q19,-144,21,-146 L21,-146 Q25,-148,26,-148 L26,-148 Q28,-148,28,-145 L28,-145 L28,-92 Q28,-90,30,-90 Q31,-89,33,-91 L33,-91 Q40,-98,46,-101 Q52,-103,58,-103 L58,-103 Q68,-103,73,-97 Q78,-91,78,-78 L78,-78 L78,-13 Q78,-9,80,-7 Q81,-6,85,-5 L85,-5 L90,-5 Q92,-4,92,-2 L92,-2 Q92,0,89,0 L89,0 L56,0 Q53,0,53,-2 L53,-2 Q53,-4,55,-5 L55,-5 L58,-5 Q62,-6,64,-7 Q65,-9,65,-13 L65,-13 L65,-76 Q65,-86,61,-90 Q58,-94,51,-94 L51,-94 Q45,-94,40,-90 Q34,-87,31,-80 Q28,-74,28,-67 L28,-67 L28,-13 Q28,-9,30,-7 Q31,-6,35,-5 L35,-5 L41,-5 Q43,-4,43,-2 L43,-2 Q43,0,40,0 L40,0"],
  "i": [45, "M23,-121 L23,-121 Q19,-121,16,-124 Q13,-127,13,-132 L13,-132 Q13,-136,16,-139 Q19,-142,23,-142 L23,-142 Q27,-142,30,-139 Q33,-136,33,-132 L33,-132 Q33,-127,30,-124 Q27,-121,23,-121 M39,0 L6,0 Q3,0,3,-2 L3,-2 Q3,-4,6,-5 L6,-5 L8,-5 Q13,-6,14,-7 Q16,-9,16,-13 L16,-13 L16,-81 Q16,-84,15,-85 Q14,-87,11,-87 L11,-87 L7,-88 Q4,-88,4,-90 L4,-90 Q4,-92,7,-92 L7,-92 Q13,-93,17,-95 Q21,-98,25,-101 L25,-101 Q26,-103,28,-103 L28,-103 Q29,-103,29,-100 L29,-100 L29,-13 Q29,-9,31,-7 Q32,-6,35,-5 L35,-5 L40,-5 Q42,-4,42,-2 L42,-2 Q42,0,39,0 L39,0"],
  "j": [43, "M23,-121 L23,-121 Q18,-121,16,-124 Q13,-127,13,-132 L13,-132 Q13,-136,16,-139 Q18,-142,23,-142 L23,-142 Q27,-142,30,-139 Q33,-136,33,-132 L33,-132 Q33,-127,30,-124 Q27,-121,23,-121 M1,43 L1,43 Q-5,43,-9,40 Q-13,37,-13,32 L-13,32 Q-13,29,-10,26 Q-8,24,-5,24 L-5,24 Q-2,24,0,26 Q1,27,2,29 Q3,32,4,33 Q5,35,8,35 L8,35 Q12,35,14,31 Q16,26,16,18 L16,18 L16,-81 Q16,-84,15,-85 Q14,-87,11,-87 L11,-87 L7,-88 Q4,-88,4,-90 L4,-90 Q4,-92,7,-92 L7,-92 Q13,-93,17,-95 Q21,-98,25,-101 L25,-101 Q26,-103,28,-103 L28,-103 Q29,-103,29,-100 L29,-100 L29,-9 Q29,15,22,29 Q14,43,1,43"],
  "k": [90, "M40,0 L5,0 Q3,0,3,-2 L3,-2 Q3,-4,5,-5 L5,-5 L8,-5 Q12,-6,14,-7 Q15,-9,15,-13 L15,-13 L15,-128 Q15,-132,14,-133 Q13,-134,10,-135 L10,-135 L6,-135 Q3,-136,3,-138 L3,-138 Q3,-140,6,-140 L6,-140 Q11,-141,15,-143 Q19,-144,21,-146 L21,-146 Q25,-148,26,-148 L26,-148 Q28,-148,28,-145 L28,-145 L28,-61 Q28,-59,30,-58 Q32,-58,33,-60 L33,-60 L57,-85 Q61,-90,60,-93 Q60,-96,56,-97 L56,-97 L51,-97 Q48,-98,48,-100 L48,-100 Q48,-102,51,-102 L51,-102 L86,-102 Q88,-102,88,-100 L88,-100 Q88,-98,86,-97 L86,-97 L84,-97 Q79,-97,75,-94 Q70,-91,64,-84 L64,-84 L51,-71 Q47,-66,49,-62 L49,-62 L75,-13 Q77,-9,79,-8 Q82,-6,86,-5 L86,-5 L88,-5 Q90,-4,90,-2 L90,-2 Q90,0,87,0 L87,0 L53,0 Q50,0,50,-2 L50,-2 Q50,-4,52,-5 L52,-5 L56,-5 Q63,-6,59,-15 L59,-15 L40,-52 Q39,-54,37,-54 Q35,-54,34,-53 L34,-53 L31,-50 Q30,-49,29,-47 Q28,-45,28,-43 L28,-43 L28,-13 Q28,-9,30,-7 Q31,-6,35,-5 L35,-5 L41,-5 Q43,-4,43,-2 L43,-2 Q43,0,40,0 L40,0"],
  "l": [44, "M40,0 L4,0 Q2,0,2,-2 L2,-2 Q2,-4,4,-5 L4,-5 L7,-5 Q11,-6,13,-7 Q15,-9,15,-13 L15,-13 L15,-128 Q15,-132,14,-133 Q13,-134,10,-135 L10,-135 L5,-135 Q3,-136,3,-138 L3,-138 Q3,-140,5,-140 L5,-140 Q11,-141,15,-143 Q19,-144,21,-146 L21,-146 Q25,-148,26,-148 L26,-148 Q28,-148,28,-145 L28,-145 L28,-13 Q28,-9,30,-7 Q31,-6,35,-5 L35,-5 L40,-5 Q42,-4,42,-2 L42,-2 Q42,0,40,0 L40,0"],
  "m": [141, "M40,0 L6,0 Q3,0,3,-2 L3,-2 Q3,-4,6,-5 L6,-5 L8,-5 Q12,-6,14,-7 Q15,-9,15,-13 L15,-13 L15,-81 Q15,-84,14,-85 Q13,-87,10,-87 L10,-87 L6,-88 Q3,-88,3,-90 L3,-90 Q3,-92,6,-92 L6,-92 Q12,-93,16,-95 Q19,-98,23,-101 L23,-101 Q24,-103,26,-103 L26,-103 Q27,-103,27,-100 L27,-100 L27,-91 Q27,-90,29,-89 Q30,-88,31,-90 L31,-90 Q39,-98,46,-100 Q52,-103,58,-103 L58,-103 Q64,-103,68,-100 Q73,-97,75,-91 L75,-91 Q75,-89,77,-89 Q78,-89,80,-90 L80,-90 Q88,-98,94,-100 Q100,-103,106,-103 L106,-103 Q115,-103,120,-97 Q125,-91,125,-78 L125,-78 L125,-13 Q125,-9,127,-7 Q128,-6,132,-5 L132,-5 L136,-5 Q139,-4,139,-2 L139,-2 Q139,0,136,0 L136,0 L102,0 Q99,0,99,-2 L99,-2 Q99,-4,101,-5 L101,-5 L104,-5 Q109,-6,110,-7 Q112,-9,112,-13 L112,-13 L112,-76 Q112,-86,108,-90 Q105,-94,99,-94 L99,-94 Q93,-94,88,-90 Q83,-87,80,-80 Q77,-74,77,-67 L77,-67 L77,-13 Q77,-9,78,-7 Q80,-6,84,-5 L84,-5 L88,-5 Q91,-4,91,-2 L91,-2 Q91,0,88,0 L88,0 L54,0 Q51,0,51,-2 L51,-2 Q51,-4,54,-5 L54,-5 L56,-5 Q61,-6,62,-7 Q63,-9,63,-13 L63,-13 L63,-76 Q63,-86,60,-90 Q56,-94,50,-94 L50,-94 Q44,-94,39,-90 Q34,-87,31,-80 Q28,-74,28,-67 L28,-67 L28,-13 Q28,-9,30,-7 Q31,-6,35,-5 L35,-5 L41,-5 Q43,-4,43,-2 L43,-2 Q43,0,40,0 L40,0"],
  "n": [94, "M40,0 L6,0 Q3,0,3,-2 L3,-2 Q3,-4,6,-5 L6,-5 L8,-5 Q12,-6,14,-7 Q15,-9,15,-13 L15,-13 L15,-81 Q15,-84,14,-85 Q13,-87,10,-87 L10,-87 L6,-88 Q3,-88,3,-90 L3,-90 Q3,-92,6,-92 L6,-92 Q12,-93,16,-95 Q19,-98,23,-101 L23,-101 Q24,-103,26,-103 L26,-103 Q27,-103,27,-100 L27,-100 L27,-91 Q27,-89,29,-89 Q30,-88,32,-90 L32,-90 Q40,-98,46,-100 Q52,-103,59,-103 L59,-103 Q68,-103,73,-97 Q78,-91,78,-78 L78,-78 L78,-13 Q78,-9,80,-7 Q81,-6,85,-5 L85,-5 L90,-5 Q92,-4,92,-2 L92,-2 Q92,0,89,0 L89,0 L56,0 Q53,0,53,-2 L53,-2 Q53,-4,55,-5 L55,-5 L58,-5 Q62,-6,64,-7 Q65,-9,65,-13 L65,-13 L65,-76 Q65,-86,61,-90 Q58,-94,51,-94 L51,-94 Q45,-94,40,-90 Q34,-87,31,-80 Q28,-74,28,-67 L28,-67 L28,-13 Q28,-9,30,-7 Q31,-6,35,-5 L35,-5 L41,-5 Q43,-4,43,-2 L43,-2 Q43,0,40,0 L40,0"],
  "o": [82, "M41,2 L41,2 Q30,2,22,-5 Q14,-12,9,-24 Q5,-36,5,-51 L5,-51 Q5,-66,9,-77 Q14,-89,22,-96 Q31,-103,41,-103 L41,-103 Q51,-103,59,-96 Q67,-89,72,-77 Q77,-66,77,-51 L77,-51 Q77,-36,72,-24 Q67,-12,59,-5 Q51,2,41,2 M41,-3 L41,-3 Q61,-3,61,-51 L61,-51 Q61,-98,41,-98 L41,-98 Q20,-98,20,-51 L20,-51 Q20,-3,41,-3"],
  "p": [89, "M42,41 L5,41 Q2,41,2,39 L2,39 Q2,37,5,36 L5,36 L8,36 Q12,35,13,34 Q15,32,15,28 L15,28 L15,-81 Q15,-84,14,-85 Q12,-87,10,-87 L10,-87 L5,-88 Q3,-88,3,-90 L3,-90 Q3,-92,6,-92 L6,-92 Q12,-93,16,-95 Q19,-98,22,-101 L22,-101 Q24,-103,25,-103 L25,-103 Q27,-103,27,-100 L27,-100 L27,-94 Q27,-93,28,-92 Q30,-92,31,-93 L31,-93 L33,-95 Q37,-99,42,-101 Q46,-103,51,-103 L51,-103 Q60,-103,68,-97 Q75,-91,79,-80 Q83,-69,83,-55 L83,-55 Q83,-38,78,-25 Q72,-13,63,-5 Q54,2,42,2 L42,2 Q36,2,32,0 L32,0 Q28,-2,28,2 L28,2 L28,28 Q28,32,30,33 Q31,35,35,35 L35,35 L42,36 Q45,37,45,39 L45,39 Q45,41,42,41 L42,41 M43,-3 L43,-3 Q54,-3,61,-16 Q68,-30,68,-52 L68,-52 Q68,-73,62,-83 Q56,-94,45,-94 L45,-94 Q38,-94,33,-89 Q28,-83,28,-73 L28,-73 L28,-23 Q28,-14,32,-8 Q36,-3,43,-3"],
  "q": [88, "M83,41 L47,41 Q44,41,44,39 L44,39 Q44,37,46,36 L46,36 L54,35 Q58,35,59,33 Q61,32,61,28 L61,28 L61,-9 Q61,-11,59,-11 Q58,-12,56,-10 L56,-10 Q51,-3,47,-1 Q43,2,36,2 L36,2 Q27,2,21,-4 Q14,-10,10,-21 Q6,-32,6,-47 L6,-47 Q6,-63,11,-76 Q16,-89,26,-96 Q35,-103,46,-103 L46,-103 Q50,-103,54,-102 Q57,-101,61,-98 L61,-98 Q66,-95,69,-100 L69,-100 Q71,-102,72,-102 Q73,-103,74,-103 L74,-103 Q76,-103,76,-100 L76,-100 Q75,-96,75,-89 Q74,-81,74,-69 L74,-69 L74,28 Q74,32,76,34 Q77,35,81,36 L81,36 L84,36 Q86,37,86,39 L86,39 Q86,41,83,41 L83,41 M41,-7 L41,-7 Q46,-7,50,-11 Q55,-14,58,-20 Q61,-26,61,-34 L61,-34 L61,-79 Q61,-88,57,-93 Q52,-98,46,-98 L46,-98 Q35,-98,28,-85 Q21,-72,21,-49 L21,-49 Q21,-29,26,-18 Q31,-7,41,-7"],
  "r": [64, "M31,-89 L31,-89 Q39,-103,51,-103 L51,-103 Q57,-103,60,-99 Q64,-95,64,-91 L64,-91 Q64,-87,62,-84 Q60,-82,56,-82 L56,-82 Q53,-82,51,-83 Q50,-85,49,-87 Q48,-89,47,-90 Q45,-92,43,-92 L43,-92 Q39,-92,36,-88 Q33,-83,31,-76 Q28,-69,28,-60 L28,-60 L28,-13 Q28,-9,30,-7 Q31,-6,35,-5 L35,-5 L41,-5 Q43,-4,43,-2 L43,-2 Q43,0,40,0 L40,0 L6,0 Q3,0,3,-2 L3,-2 Q3,-4,6,-5 L6,-5 L8,-5 Q12,-6,14,-7 Q15,-9,15,-13 L15,-13 L15,-81 Q15,-84,14,-85 Q13,-87,10,-87 L10,-87 L6,-88 Q3,-88,3,-90 L3,-90 Q3,-92,6,-92 L6,-92 Q12,-93,16,-95 Q19,-98,23,-101 L23,-101 Q24,-103,26,-103 L26,-103 Q27,-103,27,-100 L27,-100 L27,-89 Q27,-88,29,-88 Q30,-87,31,-89"],
  "s": [62, "M26,2 L26,2 Q22,2,16,1 Q11,0,8,-2 L8,-2 Q6,-3,6,-5 L6,-5 L6,-28 Q6,-31,8,-31 L8,-31 Q10,-31,11,-28 L11,-28 Q15,-14,20,-9 Q24,-3,31,-3 L31,-3 Q37,-3,41,-8 Q45,-12,45,-20 L45,-20 Q45,-28,40,-35 Q36,-41,26,-48 L26,-48 Q15,-55,10,-62 Q6,-69,6,-78 L6,-78 Q6,-89,14,-96 Q22,-103,35,-103 L35,-103 Q39,-103,43,-102 Q46,-101,49,-99 L49,-99 Q51,-98,51,-96 L51,-96 L52,-74 Q52,-71,49,-71 L49,-71 Q48,-71,47,-72 Q47,-73,46,-74 L46,-74 Q42,-87,38,-92 Q34,-98,28,-98 L28,-98 Q23,-98,20,-94 Q16,-90,16,-85 L16,-85 Q16,-78,21,-73 Q25,-68,36,-60 L36,-60 Q46,-53,51,-44 Q56,-36,56,-26 L56,-26 Q56,-14,48,-6 Q40,2,26,2"],
  "t": [52, "M29,2 L29,2 Q22,2,18,-3 Q13,-8,13,-19 L13,-19 L13,-94 Q13,-96,11,-96 L11,-96 L5,-96 Q2,-96,2,-99 L2,-99 Q2,-100,4,-102 L4,-102 Q10,-106,14,-111 Q18,-117,21,-126 L21,-126 Q23,-130,25,-130 L25,-130 Q27,-130,27,-127 L27,-127 L27,-105 Q27,-102,30,-102 L30,-102 L43,-102 Q46,-102,46,-99 L46,-99 Q46,-96,43,-96 L43,-96 L30,-96 Q27,-96,27,-94 L27,-94 L27,-19 Q27,-15,28,-12 Q30,-10,34,-10 L34,-10 Q38,-10,41,-14 Q43,-18,44,-27 L44,-27 Q44,-30,47,-30 L47,-30 Q49,-30,49,-27 L49,-27 Q48,-12,43,-5 Q37,2,29,2"],
  "u": [91, "M34,2 L34,2 Q29,2,25,0 Q20,-3,17,-7 Q14,-12,14,-20 L14,-20 L14,-90 Q14,-93,13,-95 Q12,-96,9,-96 L9,-96 L6,-97 Q2,-97,2,-99 L2,-99 Q2,-102,6,-102 L6,-102 L25,-102 Q28,-102,28,-99 L28,-99 L28,-24 Q28,-15,31,-11 Q35,-7,41,-7 L41,-7 Q47,-7,52,-11 Q57,-14,60,-20 Q62,-26,62,-33 L62,-33 L62,-90 Q62,-93,61,-95 Q60,-96,57,-96 L57,-96 L54,-97 Q51,-97,51,-99 L51,-99 Q51,-102,54,-102 L54,-102 L73,-102 Q76,-102,76,-99 L76,-99 L76,-21 Q76,-18,77,-16 Q78,-15,81,-15 L81,-15 L85,-14 Q88,-14,88,-12 L88,-12 Q88,-10,85,-10 L85,-10 Q78,-9,75,-7 Q71,-4,68,-1 L68,-1 Q66,1,65,1 L65,1 Q63,1,63,-1 L63,-1 L63,-11 Q63,-12,62,-12 Q61,-13,60,-12 L60,-12 Q53,-4,47,-1 Q41,2,34,2"],
  "v": [79, "M39,2 L39,2 Q37,2,36,0 L36,0 L10,-89 Q8,-93,7,-95 Q6,-96,3,-97 L3,-97 L0,-97 Q-3,-98,-3,-100 L-3,-100 Q-3,-102,0,-102 L0,-102 L33,-102 Q36,-102,36,-100 L36,-100 Q36,-98,33,-97 L33,-97 L30,-97 Q25,-96,24,-95 Q23,-93,24,-89 L24,-89 L41,-31 Q41,-29,43,-29 Q44,-29,45,-31 L45,-31 L61,-85 Q62,-90,62,-93 Q61,-96,56,-97 L56,-97 L52,-97 Q49,-98,49,-100 L49,-100 Q49,-102,52,-102 L52,-102 L77,-102 Q80,-102,80,-100 L80,-100 Q80,-98,78,-97 L78,-97 L76,-96 Q73,-95,71,-93 Q69,-90,67,-84 L67,-84 L41,0 Q41,2,39,2"],
  "w": [119, "M37,2 L37,2 Q35,2,34,-2 L34,-2 L10,-89 Q8,-93,7,-95 Q6,-96,3,-97 L3,-97 L0,-97 Q-3,-98,-3,-100 L-3,-100 Q-3,-102,0,-102 L0,-102 L32,-102 Q35,-102,35,-100 L35,-100 Q35,-98,33,-97 L33,-97 L29,-97 Q25,-96,23,-95 Q22,-93,23,-89 L23,-89 L39,-30 Q40,-28,41,-28 Q42,-28,43,-30 L43,-30 L57,-82 Q57,-84,57,-85 Q57,-87,57,-89 L57,-89 Q55,-94,54,-95 Q53,-96,50,-97 L50,-97 L47,-97 Q44,-98,44,-100 L44,-100 Q44,-102,47,-102 L47,-102 L79,-102 Q82,-102,82,-100 L82,-100 Q82,-98,80,-97 L80,-97 L76,-97 Q72,-96,71,-95 Q70,-93,70,-89 L70,-89 L83,-31 Q84,-29,85,-29 Q86,-29,87,-31 L87,-31 L102,-85 Q104,-90,103,-93 Q102,-96,97,-97 L97,-97 L93,-97 Q90,-98,90,-100 L90,-100 Q90,-102,93,-102 L93,-102 L118,-102 Q121,-102,121,-100 L121,-100 Q121,-98,119,-97 L119,-97 L117,-96 Q114,-95,112,-93 Q109,-90,108,-84 L108,-84 L85,-2 Q84,2,81,2 L81,2 Q79,2,78,-2 L78,-2 L62,-66 Q61,-68,60,-68 Q59,-69,58,-66 L58,-66 L41,-2 Q40,2,37,2"],
  "x": [77, "M75,0 L45,0 Q43,0,43,-2 L43,-2 Q43,-4,45,-5 L45,-5 L48,-5 Q54,-7,51,-12 L51,-12 L37,-40 Q36,-41,35,-41 Q34,-41,33,-40 L33,-40 L20,-15 Q16,-7,22,-6 L22,-6 L27,-5 Q30,-4,30,-2 L30,-2 Q30,0,27,0 L27,0 L1,0 Q-2,0,-2,-2 L-2,-2 Q-2,-4,1,-5 L1,-5 L3,-6 Q7,-7,10,-9 Q12,-11,16,-18 L16,-18 L31,-45 Q33,-48,31,-51 L31,-51 L12,-89 Q10,-93,9,-95 Q7,-96,5,-97 L5,-97 L2,-97 Q0,-98,0,-100 L0,-100 Q0,-102,2,-102 L2,-102 L32,-102 Q35,-102,35,-100 L35,-100 Q35,-98,32,-97 L32,-97 L29,-97 Q23,-95,26,-90 L26,-90 L40,-64 Q40,-62,41,-62 Q42,-62,43,-64 L43,-64 L55,-87 Q60,-95,54,-96 L54,-96 L49,-97 Q46,-98,46,-100 L46,-100 Q46,-102,49,-102 L49,-102 L74,-102 Q77,-102,77,-100 L77,-100 Q77,-98,75,-97 L75,-97 L72,-96 Q69,-96,66,-93 Q63,-91,59,-84 L59,-84 L46,-58 Q44,-55,45,-52 L45,-52 L65,-13 Q67,-9,69,-7 Q70,-6,72,-5 L72,-5 L75,-5 Q78,-4,78,-2 L78,-2 Q78,0,75,0 L75,0"],
  "y": [80, "M17,41 L17,41 Q11,41,8,37 Q5,34,5,29 L5,29 Q5,25,7,22 Q9,20,13,20 L13,20 Q16,20,18,21 Q19,23,20,24 Q20,26,21,28 Q21,29,23,29 L23,29 Q25,29,27,26 Q29,23,32,13 L32,13 Q34,7,35,2 Q35,-2,35,-7 Q34,-12,31,-19 L31,-19 L10,-89 Q8,-93,7,-95 Q6,-96,3,-97 L3,-97 L0,-97 Q-3,-98,-3,-100 L-3,-100 Q-3,-102,0,-102 L0,-102 L33,-102 Q36,-102,36,-100 L36,-100 Q36,-98,33,-97 L33,-97 L30,-97 Q25,-96,24,-95 Q23,-93,24,-89 L24,-89 L42,-30 Q42,-28,44,-28 Q45,-28,45,-30 L45,-30 L62,-85 Q64,-90,63,-93 Q63,-96,58,-97 L58,-97 L53,-97 Q51,-98,51,-100 L51,-100 Q51,-102,54,-102 L54,-102 L79,-102 Q82,-102,82,-100 L82,-100 Q82,-98,79,-97 L79,-97 L78,-96 Q75,-95,73,-93 Q71,-90,68,-84 L68,-84 L39,9 Q34,23,31,30 Q27,37,24,39 Q21,41,17,41"],
  "z": [71, "M58,0 L6,0 Q3,0,3,-3 L3,-3 Q3,-3,4,-5 Q4,-6,5,-8 L5,-8 L50,-93 Q51,-94,50,-96 Q49,-97,47,-97 L47,-97 L39,-97 Q29,-97,25,-93 Q20,-90,17,-84 L17,-84 L12,-74 Q11,-72,9,-72 L9,-72 Q7,-72,7,-75 L7,-75 L12,-102 Q13,-107,16,-107 L16,-107 Q18,-107,18,-106 Q18,-104,20,-103 Q21,-102,24,-102 L24,-102 L64,-102 Q67,-102,67,-99 L67,-99 Q67,-99,67,-97 Q66,-96,65,-94 L65,-94 L21,-9 Q20,-8,21,-6 Q21,-5,23,-5 L23,-5 L32,-5 Q44,-5,49,-8 Q54,-12,57,-19 L57,-19 L63,-34 Q64,-36,66,-36 L66,-36 Q68,-36,68,-33 L68,-33 L62,-4 Q62,0,58,0 L58,0"],
  ".": [43, "M21,2 L21,2 Q17,2,14,-1 Q11,-4,11,-9 L11,-9 Q11,-13,14,-16 Q17,-19,21,-19 L21,-19 Q25,-19,29,-16 Q32,-13,32,-9 L32,-9 Q32,-4,29,-1 Q25,2,21,2"],
  ",": [43, "M15,31 L15,31 Q13,33,11,32 L11,32 Q10,31,12,28 L12,28 Q18,22,20,17 Q23,12,23,7 L23,7 Q23,4,21,2 Q19,0,17,-1 Q15,-2,14,-4 Q12,-6,12,-10 L12,-10 Q12,-14,15,-16 Q18,-19,22,-19 L22,-19 Q27,-19,30,-16 Q33,-12,33,-6 L33,-6 Q33,5,28,15 Q23,25,15,31"],
  "'": [47, "M23,-98 L23,-98 Q21,-98,21,-101 L21,-101 Q21,-110,19,-117 Q17,-123,16,-128 Q14,-132,14,-136 L14,-136 Q14,-140,17,-143 Q19,-146,23,-146 L23,-146 Q28,-146,30,-143 Q32,-140,32,-136 L32,-136 Q32,-132,31,-128 Q29,-123,28,-117 Q26,-110,26,-101 L26,-101 Q26,-98,23,-98"],
  "&": [116, "M41,2 L41,2 Q30,2,22,-3 Q15,-8,11,-16 Q6,-24,6,-34 L6,-34 Q6,-49,15,-61 Q23,-73,36,-81 L36,-81 Q38,-83,37,-85 L37,-85 Q31,-95,28,-102 Q25,-109,25,-117 L25,-117 Q25,-125,29,-132 Q33,-139,40,-143 Q47,-147,56,-147 L56,-147 Q65,-147,71,-143 Q76,-139,79,-133 Q82,-128,82,-122 L82,-122 Q82,-112,76,-103 Q70,-95,55,-87 L55,-87 Q53,-86,54,-84 L54,-84 L80,-43 Q81,-41,82,-41 Q83,-42,84,-43 L84,-43 Q86,-48,88,-52 Q90,-57,91,-60 L91,-60 Q93,-66,93,-69 Q92,-72,88,-72 L88,-72 L81,-73 Q78,-73,78,-76 L78,-76 Q78,-78,81,-78 L81,-78 L116,-78 Q119,-78,119,-75 L119,-75 Q119,-73,116,-73 L116,-73 L112,-73 Q108,-72,104,-69 Q100,-67,97,-59 L97,-59 Q95,-55,93,-49 Q90,-43,87,-37 L87,-37 Q86,-34,87,-30 L87,-30 L99,-12 Q101,-9,103,-7 Q104,-6,106,-5 L106,-5 L115,-5 Q118,-4,118,-2 L118,-2 Q118,0,115,0 L115,0 L94,0 Q91,0,89,-3 L89,-3 L79,-18 Q78,-20,76,-18 L76,-18 Q67,-7,59,-3 Q50,2,41,2 M52,-92 L52,-92 Q62,-97,66,-105 Q71,-113,71,-121 L71,-121 Q71,-126,69,-130 Q68,-135,65,-138 Q62,-141,55,-141 L55,-141 Q47,-141,42,-135 Q37,-129,37,-121 L37,-121 Q37,-115,40,-109 Q42,-103,49,-93 L49,-93 Q50,-90,52,-92 M44,-8 L44,-8 Q51,-8,58,-11 Q65,-14,72,-23 L72,-23 Q74,-26,72,-30 L72,-30 L42,-76 Q41,-78,38,-77 L38,-77 Q29,-70,24,-60 Q20,-50,20,-38 L20,-38 Q20,-25,26,-16 Q31,-8,44,-8"],
  "-": [86, "M68,-52 L18,-52 Q16,-52,16,-54 L16,-54 L16,-57 Q16,-59,18,-59 L18,-59 L68,-59 Q70,-59,70,-57 L70,-57 L70,-54 Q70,-52,68,-52 L68,-52"],
  "+": [106, "M55,-31 L52,-31 Q50,-31,50,-33 L50,-33 L50,-71 L14,-71 Q12,-71,12,-73 L12,-73 L12,-76 Q12,-78,14,-78 L14,-78 L50,-78 L50,-116 Q50,-118,52,-118 L52,-118 L55,-118 Q57,-118,57,-116 L57,-116 L57,-78 L92,-78 Q94,-78,94,-76 L94,-76 L94,-73 Q94,-71,92,-71 L92,-71 L57,-71 L57,-33 Q57,-31,55,-31 L55,-31"],
  " ": [34, ""],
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
