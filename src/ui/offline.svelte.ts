import { registerSW } from 'virtual:pwa-register'
import { canStore } from '../storage'

type Status = 'preparing' | 'ready' | 'notReady' | 'unsupported'
export const offline = $state<{ status: Status }>({ status: canStore && 'serviceWorker' in navigator ? 'preparing' : 'unsupported' })

// The largest things the site needs in the air. All must really be in storage before we say it is ready.
const NEEDED = ['globe/day.webp', 'globe/night.webp']
const PATIENCE = 60_000

async function check(): Promise<boolean> {
  const reg = await navigator.serviceWorker.getRegistration()
  if (!reg) {
    // The browser gives up completely when one file fails, so start again.
    await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
    return false
  }
  if (!reg.active) return false
  // Everything the saved page itself loads, which after an update can differ from the page now open.
  const saved = (url: string) => caches.match(new URL(url, document.baseURI).href, { ignoreSearch: true, ignoreVary: true })
  const html = await (await saved('index.html'))?.text()
  if (!html) return false
  const assets = [...html.matchAll(/(?:src|href)="([^"]*\/assets\/[^"]+)"/g)].map((m) => m[1])
  const found = await Promise.all([...NEEDED, ...assets].map(saved))
  return assets.length > 0 && found.every((r) => r?.ok)
}

export async function prepareOffline() {
  if (offline.status === 'unsupported') return
  if (import.meta.env.DEV) {
    offline.status = 'notReady'
    return
  }
  // A new version takes over at once, so nobody stays on an old one. The open page reloads only if
  // nobody has started using it. Otherwise it carries on, and the next visit opens the new version.
  let touched = false
  for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => (touched = true), { once: true, capture: true })
  registerSW({ immediate: true, onNeedReload: () => void (touched || location.reload()) })

  const start = Date.now()
  while (!(await check().catch(() => false))) {
    const late = Date.now() - start > PATIENCE
    if (late) offline.status = 'notReady'
    await new Promise((r) => setTimeout(r, late ? 5000 : 1500))
  }
  offline.status = 'ready'
  navigator.storage?.persist?.().catch(() => {})
}
