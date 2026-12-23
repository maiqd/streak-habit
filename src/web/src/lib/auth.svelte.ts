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

export type SessionStatus = 'unknown' | 'signed-in' | 'signed-out'
let status = $state<SessionStatus>('unknown')
const listeners = new Set<() => void>()
const notify = () => { for (const cb of listeners) cb() }

export const auth = {
  get email() { return email },
  // 'unknown' means the server could not be asked, which must never look like a sign-out.
  get status() { return status },

  async refresh() {
    try {
      const res = await authRequest(AUTH_PATHS.me)
      if (res.ok) {
        const body: unknown = await res.json()
        if (body && typeof body === 'object' && 'email' in body && typeof (body as { email: unknown }).email === 'string') {
          email = (body as { email: string }).email
          status = 'signed-in'
        } else status = 'unknown'
      } else if (res.status === 401) this.expire()
      else status = 'unknown'
    } catch {
      status = 'unknown'
    }
    notify()
  },

  async login(emailInput: string, password: string) {
    return signedIn(await postAuth(AUTH_PATHS.login, emailInput, password))
  },

  async register(emailInput: string, password: string) {
    return signedIn(await postAuth(AUTH_PATHS.register, emailInput, password))
  },

  // Only the server can clear the session cookie, so an unreachable server means still signed in.
  async logout(): Promise<boolean> {
    try {
      const res = await authRequest(AUTH_PATHS.logout, { method: 'POST' })
      if (!res.ok && res.status !== 401) return false
    } catch {
      return false
    }
    this.expire()
    notify()
    return true
  },

  expire() {
    email = null
    status = 'signed-out'
  },

  onChange(cb: () => void): () => void {
    listeners.add(cb)
    return () => void listeners.delete(cb)
  },
}

function signedIn(result: AuthResult): AuthResult {
  if (result.ok) {
    status = 'signed-in'
    notify()
  }
  return result
}
