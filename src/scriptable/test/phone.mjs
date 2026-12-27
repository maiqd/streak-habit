// A stand-in for Scriptable on one iPhone: files and Keychain are kept between runs,
// and the network, the clock and the answers to alerts are controlled by the test.
import { readFileSync } from 'node:fs'

const PRODUCTION_API = 'https://api.habit.datmai.net'
const STATE_FILE = '/documents/streak-widget.json'
const AsyncFunction = (async () => {}).constructor

export function phone(api, file = 'streak-widget.js') {
  const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
  if (!source.includes(PRODUCTION_API)) throw new Error('The API address in the script changed.')

  const files = new Map()
  const keys = new Map()
  const p = {
    files,
    keys,
    offline: false,
    locked: false,
    loseAnswerTo: null, // part of a path: the server handles that request once, but the answer is lost
    requests: [],
    alerts: [],
    answers: [], // for each alert: a button's title, its index, -1 for cancel, or { fields } to fill in and confirm
    previews: 0,
    state: () => JSON.parse(files.get(STATE_FILE) ?? 'null'),
  }

  class Request {
    constructor(url) {
      this.url = url
    }
    async loadString() {
      p.requests.push(`${this.method} ${this.url.replace(api, '')}`)
      if (p.offline) throw new Error('offline')
      const r = await fetch(this.url, { method: this.method, headers: this.headers, body: this.body })
      const text = await r.text()
      this.response = { statusCode: r.status }
      if (p.loseAnswerTo && this.url.includes(p.loseAnswerTo)) {
        p.loseAnswerTo = null
        throw new Error('lost answer')
      }
      return text
    }
  }

  const Keychain = {
    contains: (k) => keys.has(k),
    get(k) {
      if (!keys.has(k)) throw new Error('no such key')
      return keys.get(k)
    },
    set: (k, v) => keys.set(k, v),
    remove: (k) => keys.delete(k),
  }

  const fileManager = {
    documentsDirectory: () => '/documents',
    joinPath: (a, b) => `${a}/${b}`,
    fileExists: (f) => files.has(f),
    readString(f) {
      if (p.locked) throw new Error('locked')
      return files.get(f)
    },
    writeString: (f, text) => files.set(f, text),
    remove: (f) => files.delete(f),
  }

  class Alert {
    buttons = []
    fields = []
    addAction(title) {
      this.buttons.push(title)
    }
    addDestructiveAction(title) {
      this.buttons.push(title)
    }
    addCancelAction() {}
    addTextField() {}
    addSecureTextField() {}
    async presentAlert() {
      p.alerts.push(`${this.title} | ${this.message}`)
      const answer = p.answers.shift()
      if (answer === undefined) throw new Error(`Unexpected alert: ${this.title} ${this.message}`)
      if (typeof answer === 'string') return this.buttons.indexOf(answer)
      if (typeof answer === 'number') return answer
      this.fields = answer.fields
      return 0
    }
    presentSheet() {
      return this.presentAlert()
    }
    textFieldValue(i) {
      return this.fields[i]
    }
  }

  // Widgets and stacks only remember their texts and tap actions. all() collects them from the whole tree.
  function stack() {
    const own = { texts: [], actions: [] }
    const children = []
    return {
      addText(text) {
        own.texts.push(text)
        return {}
      },
      addImage: () => ({}),
      addSpacer() {},
      addStack() {
        children.push(stack())
        return children.at(-1)
      },
      setAction(title, { id }) {
        if (typeof id !== 'string' || !id) throw new Error('An action needs an id.')
        own.actions.push(id)
      },
      setPadding() {},
      layoutVertically() {},
      centerAlignContent() {},
      async presentMedium() {
        p.previews++
      },
      all: (kind) => [...own[kind], ...children.flatMap((c) => c.all(kind))],
    }
  }

  const nothing = () => {}
  const methods = (...names) => class { constructor() { for (const n of names) this[n] = nothing } }
  const DrawContext = class extends methods('setFillColor', 'setStrokeColor', 'setLineWidth', 'addPath', 'fillPath', 'strokePath', 'fillRect', 'fillEllipse', 'strokeEllipse') {
    getImage() {
      return {}
    }
  }
  const Path = methods('move', 'addLine', 'addCurve', 'addQuadCurve', 'closeSubpath', 'addRoundedRect')
  class Color {
    constructor(hex) {
      if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`Not a colour: ${hex}`)
    }
    static dynamic(light) {
      return light
    }
  }
  const font = () => ({})
  const Font = { regularSystemFont: font, semiboldSystemFont: font, boldSystemFont: font, thinSystemFont: font }
  const Plain = class {}

  // Runs the script once, as a widget or (app: true) inside Scriptable, and returns the widget.
  // expose: names from the script to return instead, for testing its functions directly.
  p.run = async ({ family = 'medium', parameter = null, tap = null, app = false, now = null, expose = null } = {}) => {
    let widget = null
    let completed = false
    const Clock = now
      ? class extends Date {
          constructor(...a) {
            super(...(a.length ? a : [now]))
          }
          static now() {
            return new Date(now).getTime()
          }
        }
      : Date
    const globals = {
      Alert, Color, DrawContext, Font, Keychain, Path, Request,
      Date: Clock,
      Device: { screenSize: () => ({ width: 402 }) },
      FileManager: { local: () => fileManager },
      LinearGradient: Plain, Point: Plain, Rect: Plain, Size: Plain,
      ListWidget: function () {
        return stack()
      },
      SFSymbol: { named: () => ({ applyFont: nothing, image: {} }) },
      Script: { setWidget: (w) => (widget = w), complete: () => (completed = true) },
      Timer: { schedule: (ms, _repeats, done) => setTimeout(done, ms) },
      UUID: { string: () => crypto.randomUUID().toUpperCase() },
      args: { widgetAction: tap ? { id: tap } : null, widgetParameter: parameter },
      config: { runsInApp: app, widgetFamily: app ? undefined : family },
    }
    const body = source.replace(PRODUCTION_API, api) + (expose ? `\nreturn { ${expose.join(', ')} }` : '')
    const result = await new AsyncFunction(...Object.keys(globals), body)(...Object.values(globals))
    if (!completed) throw new Error('The script did not call Script.complete().')
    return expose ? result : widget
  }
  return p
}
