import { registerSW } from 'virtual:pwa-register'

type Status = 'preparing' | 'ready' | 'notReady' | 'unsupported'
export const offline = $state<{ status: Status }>({ status: 'serviceWorker' in navigator ? 'preparing' : 'unsupported' })

// The largest things the site needs in the air. All must really be in storage before we say it is ready.
const NEEDED = ['index.html', 'globe/day.webp', 'globe/night.webp']
const PATIENCE = 60_000

async function check(): Promise<boolean> {
  const reg = await navigator.serviceWorker.getRegistration()
  if (!reg) {
    // The browser gives up completely when one file fails, so start again.
    await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
    return false
  }
  if (!reg.active) return false
  // Only our own files. The host may add scripts to the page that are not needed and never saved.
  const own = new URL('assets/', document.baseURI).href
  const scripts = [...document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>('script[src],link[rel=stylesheet]')]
    .map((e) => ('src' in e ? e.src : e.href))
    .filter((u) => u.startsWith(own))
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
  // A new version reloads the page only if nobody has started using it. Otherwise it waits for the next visit.
  let touched = false
  for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => (touched = true), { once: true, capture: true })
  const update = registerSW({ immediate: true, onNeedRefresh: () => void (touched || update(true)) })

  const start = Date.now()
  while (!(await check().catch(() => false))) {
    const late = Date.now() - start > PATIENCE
    if (late) offline.status = 'notReady'
    await new Promise((r) => setTimeout(r, late ? 5000 : 1500))
  }
  offline.status = 'ready'
  navigator.storage?.persist?.().catch(() => {})
}
