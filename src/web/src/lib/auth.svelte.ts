import { AUTH_PATHS, authRequest } from './api'

type AuthResult = { ok: true } | { ok: false; error: string }

const NETWORK_ERROR = 'Could not reach the server.'

let email = $state<string | null>(null)

async function readError(res: Response): Promise<string> {
  try {
    const body: unknown = await res.json()
    if (body && typeof body === 'object' && 'error' in body && typeof (body as { error: unknown }).error === 'string')
      return (body as { error: string }).error
  } catch {
    /* non-JSON */
  }
  return 'Something went wrong.'
}

async function postAuth(path: string, emailInput: string, password: string): Promise<AuthResult> {
  try {
    const res = await authRequest(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailInput, password }),
    })

    if (res.ok) {
      const body: unknown = await res.json()
      if (body && typeof body === 'object' && 'email' in body && typeof (body as { email: unknown }).email === 'string') {
        email = (body as { email: string }).email
        return { ok: true }
      }
      email = emailInput.trim()
      return { ok: true }
    }

    return { ok: false, error: await readError(res) }
  } catch {
    return { ok: false, error: NETWORK_ERROR }
  }
}

export const auth = {
  get email() { return email },

  async refresh() {
    try {
      const res = await authRequest(AUTH_PATHS.me)
      if (!res.ok) {
        email = null
        return
      }
      const body: unknown = await res.json()
      if (body && typeof body === 'object' && 'email' in body && typeof (body as { email: unknown }).email === 'string')
        email = (body as { email: string }).email
      else email = null
    } catch {
      email = null
    }
  },

  login(emailInput: string, password: string) {
    return postAuth(AUTH_PATHS.login, emailInput, password)
  },

  register(emailInput: string, password: string) {
    return postAuth(AUTH_PATHS.register, emailInput, password)
  },

  async logout() {
    try {
      await authRequest(AUTH_PATHS.logout, { method: 'POST' })
    } catch {
      /* offline: still clear local session state */
    }
    email = null
  },
}