import { afterEach, describe, expect, it, vi } from 'vitest'
import { browserPush } from './pushEnv'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15'
const nav = (over: Record<string, unknown>) => vi.stubGlobal('navigator', { userAgent: MAC, maxTouchPoints: 0, ...over })
afterEach(() => vi.unstubAllGlobals())

describe('browserPush', () => {
  it('needs installing only in a browser tab on an iPhone or iPad', () => {
    nav({ userAgent: IPHONE, maxTouchPoints: 5 })
    expect(browserPush.needsInstall()).toBe(true)
    nav({ userAgent: IPHONE, maxTouchPoints: 5, standalone: true })
    expect(browserPush.needsInstall()).toBe(false)
    nav({ maxTouchPoints: 5 }) // iPads call themselves Macs
    expect(browserPush.needsInstall()).toBe(true)
    nav({})
    expect(browserPush.needsInstall()).toBe(false)
  })
  it('is unsupported without a service worker, push or notifications', () => {
    nav({})
    expect(browserPush.supported()).toBe(false)
    expect(browserPush.permission()).toBe('default')
  })
  it('subscribes with the key as bytes and always promises to show', async () => {
    const subscribe = vi.fn(async (_: PushSubscriptionOptionsInit) => 'sub')
    nav({ serviceWorker: { ready: Promise.resolve({ pushManager: { subscribe } }) } })
    await browserPush.subscribe('BP_-')
    const options = subscribe.mock.calls[0][0]
    expect(options.userVisibleOnly).toBe(true)
    expect([...(options.applicationServerKey as Uint8Array)]).toEqual([4, 255, 254])
  })
  it('gives up when the service worker never starts', async () => {
    vi.useFakeTimers()
    nav({ serviceWorker: { ready: new Promise(() => {}) } })
    const failed = expect(browserPush.subscribe('BAEC')).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(10_000)
    await failed
    vi.useRealTimers()
  })
  it('sets and clears the number, and ignores browsers without one', () => {
    const setAppBadge = vi.fn(async () => {}), clearAppBadge = vi.fn(async () => {})
    nav({ setAppBadge, clearAppBadge })
    browserPush.setBadge(2)
    browserPush.setBadge(0)
    expect(setAppBadge.mock.calls).toEqual([[2]])
    expect(clearAppBadge).toHaveBeenCalledOnce()
    nav({})
    expect(() => browserPush.setBadge(1)).not.toThrow()
  })
})
