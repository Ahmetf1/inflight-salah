// Visitor numbers, without cookies (goatcounter.com). Sends only the names below.
// Flight numbers, airports, positions and prayers must never be sent.
const COUNTER = 'https://ahmetf1.goatcounter.com/count'
const SITE = 'salah-in-flight.netlify.app'
const WAITING = 'openedOffline'

type Action = 'flight-saved' | 'backup-image-saved' | 'opened-offline' | 'language-en' | 'language-tr'

function send(path: string, event: boolean) {
  if (location.hostname !== SITE) return
  const q = new URLSearchParams({ p: path, t: event ? path : 'Salah in flight', s: String(screen.width), rnd: Math.random().toString(36).slice(2, 7) })
  if (event) q.set('e', 'true')
  else if (document.referrer) q.set('r', document.referrer)
  // GoatCounter leaves out automated browsers marked this way.
  if (navigator.webdriver) q.set('b', '153')
  navigator.sendBeacon?.(`${COUNTER}?${q}`)
}

export const count = (action: Action) => send(action, true)

/** Counts this visit. A visit without internet is remembered and counted the next time there is a connection. */
export function countVisit(language: 'en' | 'tr') {
  const online = () => {
    send('/', false)
    count(`language-${language}`)
    if (localStorage.getItem(WAITING)) {
      localStorage.removeItem(WAITING)
      count('opened-offline')
    }
  }
  if (navigator.onLine) return online()
  localStorage.setItem(WAITING, '1')
  addEventListener('online', online, { once: true })
}
