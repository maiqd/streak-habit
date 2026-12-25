export const API_BASE = import.meta.env.DEV ? 'http://localhost:5042' : 'https://api.habit.datmai.net'

export const AUTH_PATHS = {
  login: '/auth/login',
  register: '/auth/register',
  logout: '/auth/logout',
  me: '/auth/me',
} as const

export const SYNC_PATH = '/sync'

export const REMINDER_PATHS = {
  status: '/reminders', // also takes the new time, as POST
  device: '/reminders/device',
  remove: '/reminders/device/remove',
} as const

const REQUEST_HEADER = 'X-Streak-Request'
const REQUEST_HEADER_VALUE = '1'

export function authRequest(path: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase()
  const headers = new Headers(init.headers)
  if (method === 'POST') headers.set(REQUEST_HEADER, REQUEST_HEADER_VALUE)

  return fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers,
  })
}

export async function readError(res: Response): Promise<string> {
  try {
    const body: unknown = await res.json()
    if (body && typeof body === 'object' && 'error' in body && typeof (body as { error: unknown }).error === 'string')
      return (body as { error: string }).error
  } catch {
    /* non-JSON */
  }
  return 'Something went wrong.'
}
