import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { auth } from '../lib/auth.svelte'
import { router } from '../lib/router.svelte'
import Login from './Login.svelte'

describe('Login', () => {
  afterEach(async () => {
    cleanup()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'Unauthorized.' }), { status: 401 })))
    await auth.refresh()
    vi.unstubAllGlobals()
  })

  it('enables email and password, keeps Google and passkey disabled', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'Unauthorized.' }), { status: 401 })))
    render(Login)
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled())
    expect(screen.getByLabelText(/^email$/i)).not.toBeDisabled()
    expect(screen.getByLabelText(/password/i)).not.toBeDisabled()
    expect(screen.getByRole('button', { name: /google/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /passkey/i })).toBeDisabled()
    expect(screen.queryByText('Accounts coming soon')).not.toBeInTheDocument()
  })

  it('signs in and navigates home', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (String(url).endsWith('/auth/me')) return new Response(JSON.stringify({ error: 'Unauthorized.' }), { status: 401 })
      return new Response(JSON.stringify({ email: 'a@example.com' }), { status: 200 })
    }))
    render(Login)
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled())
    await fireEvent.input(screen.getByLabelText(/^email$/i), { target: { value: 'a@example.com' } })
    await fireEvent.input(screen.getByLabelText(/password/i), { target: { value: 'password1' } })
    await fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(router.path).toBe('/'))
  })

  it('"Use without login" navigates home', async () => {
    location.hash = '#/login'
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'Unauthorized.' }), { status: 401 })))
    render(Login)
    await fireEvent.click(screen.getByRole('button', { name: 'Use without login' }))
    expect(router.path).toBe('/')
    expect(location.hash).toBe('#/')
  })
})