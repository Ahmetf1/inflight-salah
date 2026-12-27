import { registerSW } from 'virtual:pwa-register'

type Status = 'preparing' | 'ready' | 'notReady' | 'unsupported'
export const offline = $state<{ status: Status }>({ status: 'serviceWorker' in navigator ? 'preparing' : 'unsupported' })

// The largest things the site needs in the air. All must really be in storage before we say it is ready.
const NEEDED = ['index.html', 'globe/day.webp', 'globe/night.webp']

async function check(): Promise<boolean> {
  const reg = await navigator.serviceWorker.getRegistration()
  if (!reg?.active) return false
  const scripts = [...document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>('script[src],link[rel=stylesheet]')].map((e) =>
    'src' in e ? e.src : e.href)
  const urls = [...NEEDED.map((n) => new URL(n, document.baseURI).href), ...scripts]
  const found = await Promise.all(urls.map((u) => caches.match(u, { ignoreSearch: true })))
  return found.every((r) => r?.ok)
}

export async function prepareOffline() {
  if (offline.status === 'unsupported') return
  if (import.meta.env.DEV) {
    offline.status = 'notReady'
    return
  }
  registerSW({ immediate: true, onRegisterError: () => (offline.status = 'notReady') })
  for (let i = 0; i < 40; i++) {
    if (await check().catch(() => false)) {
      offline.status = 'ready'
      navigator.storage?.persist?.().catch(() => {})
      return
    }
    await new Promise((r) => setTimeout(r, 1500))
  }
  offline.status = 'notReady'
}
