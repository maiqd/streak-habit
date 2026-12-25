// What the browser offers for push, behind an interface because jsdom has none of it.
export interface PushEnv {
  supported(): boolean
  needsInstall(): boolean
  permission(): NotificationPermission
  ask(): Promise<NotificationPermission>
  subscription(): Promise<PushSubscription | null>
  subscribe(publicKey: string): Promise<PushSubscription>
  setBadge(count: number): void
  timeZone(): string | null
}

// A worker that never starts would otherwise leave the switch waiting forever.
const WORKER_TIMEOUT = 10_000

const isAppleMobile = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
const isInstalled = () => (navigator as { standalone?: boolean }).standalone === true

async function worker(): Promise<ServiceWorkerRegistration> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('No service worker')), WORKER_TIMEOUT) })
  try {
    return await Promise.race([navigator.serviceWorker.ready, timeout])
  } finally {
    clearTimeout(timer)
  }
}

const keyBytes = (key: string) => Uint8Array.from(atob(key.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))

export const browserPush: PushEnv = {
  supported: () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
  // iPhones offer push only to an app on the Home Screen.
  needsInstall: () => isAppleMobile() && !isInstalled(),
  permission: () => ('Notification' in window ? Notification.permission : 'default'),
  ask: () => Notification.requestPermission(),
  subscription: async () => (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) ?? null,
  subscribe: async (publicKey) => (await worker()).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }),
  setBadge: (count) => {
    if (!('setAppBadge' in navigator)) return
    void (count > 0 ? navigator.setAppBadge(count) : navigator.clearAppBadge()).catch(() => {})
  },
  timeZone: () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null } catch { return null } },
}
