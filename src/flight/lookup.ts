import airlines from '../data/airlines.json'
import { directRoute, type Route } from '../engine/path'
import { airport, type Airport } from './airports'

const ROUTES = 'https://vrs-standing-data.adsb.lol/routes'

/** Splits "TK 1", "TK0001" or "THY1" into possible radio callsigns. */
export function callsigns(input: string): string[] {
  const s = input.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const icao = /^([A-Z]{3})0*(\d{1,4}[A-Z]{0,2})$/.exec(s)
  if (icao) return [icao[1] + icao[2]]
  const iata = /^([A-Z0-9]{2})0*(\d{1,4}[A-Z]?)$/.exec(s)
  if (!iata) return []
  return ((airlines as Record<string, string[]>)[iata[1]] ?? []).slice(0, 4).map((a) => a + iata[2])
}

/** The airports a flight number serves, in order. More than two means it makes stops. */
export async function findFlight(input: string): Promise<{ callsign: string; stops: Airport[] } | null> {
  for (const callsign of callsigns(input)) {
    const res = await fetch(`${ROUTES}/${callsign.slice(0, 2)}/${callsign}.json`, { signal: AbortSignal.timeout(12_000) })
    if (res.status === 404) continue
    if (!res.ok) throw new Error(`Route lookup failed: HTTP ${res.status}`)
    const codes = String((await res.json()).airport_codes ?? '').split('-')
    const stops = codes.map((c) => airport(c)).filter((a): a is Airport => !!a)
    if (stops.length >= 2) return { callsign, stops }
  }
  return null
}

interface Track {
  callsign: string
  date: string
  takeoff: string
  minutes: number
  points: [number, number, number][]
}

const clockGap = (a: string, b: number) => {
  const m = +a.slice(0, 2) * 60 + +a.slice(3)
  const d = Math.abs(m - b) % 1440
  return Math.min(d, 1440 - d)
}

async function getTracks(file: string) {
  const res = await fetch(`${import.meta.env.BASE_URL}tracks/${file}.json`, { signal: AbortSignal.timeout(12_000) })
  if (!res.ok) throw new Error(`Tracks: HTTP ${res.status}`)
  return res.json()
}

/**
 * The most recent real track for this flight. Falls back to another flight between the same
 * airports only if it left at a similar time, because routes change through the day.
 * `route.unchecked` means the search itself failed, for example on Wi-Fi without internet.
 */
export async function findRoute(from: Airport, to: Airport, takeoffUtc: number, callsign?: string): Promise<{ route: Route; minutes?: number }> {
  const direct = { route: directRoute(from.at, to.at) }
  let tracks: Track[]
  try {
    const name = `${from.iata}-${to.iata}`
    if (!((await getTracks('index')).routes as string[]).includes(name)) return direct
    tracks = (await getTracks(name)).flights
  } catch {
    return { route: { ...direct.route, unchecked: true } }
  }
  const left = Math.floor((takeoffUtc % 86_400_000) / 60_000)
  const best =
    tracks.find((t) => t.callsign === callsign) ??
    tracks.filter((t) => clockGap(t.takeoff, left) <= 180).sort((a, b) => clockGap(a.takeoff, left) - clockGap(b.takeoff, left))[0]
  if (!best) return direct
  return {
    minutes: best.minutes,
    route: {
      kind: 'track',
      flown: best.date,
      sameFlight: best.callsign === callsign,
      points: [
        { f: 0, lat: from.at[0], lon: from.at[1] },
        ...best.points.slice(1, -1).map(([f, lat, lon]) => ({ f, lat, lon })),
        { f: 1, lat: to.at[0], lon: to.at[1] },
      ],
    },
  }
}
