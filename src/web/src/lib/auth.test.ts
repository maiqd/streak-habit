import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { auth } from './auth.svelte'

const reply = (status: number, body: unknown = {}) => new Response(status === 204 ? null : JSON.stringify(body), { status })
const serve = (f: () => Response | Promise<Response>) => vi.stubGlobal('fetch', vi.fn(async () => f()))
const offline = () => serve(() => { throw new TypeError('Failed to fetch') })
const signIn = async () => { serve(() => reply(200, { email: 'a@x.com' })); await auth.refresh() }

beforeEach(() => auth.expire())
afterEach(() => vi.unstubAllGlobals())

describe('session status', () => {
  it('200 is signed in', async () => {
    await signIn()
    expect([auth.status, auth.email]).toEqual(['signed-in', 'a@x.com'])
  })
  it('401 is signed out', async () => {
    await signIn()
    serve(() => reply(401))
    await auth.refresh()
    expect([auth.status, auth.email]).toEqual(['signed-out', null])
  })
  it.each([['offline start', offline], ['server error', () => serve(() => reply(500))]])('%s is unknown and keeps the email', async (_name, fail) => {
    await signIn()
    fail()
    await auth.refresh()
    expect([auth.status, auth.email]).toEqual(['unknown', 'a@x.com'])
  })
  it('login notifies on success only', async () => {
    const cb = vi.fn(), off = auth.onChange(cb)
    serve(() => reply(401, { error: 'no' }))
    await auth.login('a@x.com', 'password1')
    expect(cb).not.toHaveBeenCalled()
    serve(() => reply(200, { email: 'a@x.com' }))
    await auth.login('a@x.com', 'password1')
    expect(cb).toHaveBeenCalledTimes(1)
    expect(auth.status).toBe('signed-in')
    off()
  })
})

describe('logout', () => {
  it.each([204, 401])('%i signs out', async (status) => {
    await signIn()
    serve(() => reply(status))
    expect(await auth.logout()).toBe(true)
    expect([auth.status, auth.email]).toEqual(['signed-out', null])
  })
  it.each([['offline', offline], ['500', () => serve(() => reply(500))]])('%s stays signed in', async (_name, fail) => {
    await signIn()
    fail()
    expect(await auth.logout()).toBe(false)
    expect([auth.status, auth.email]).toEqual(['signed-in', 'a@x.com'])
  })
})
