import { distanceKm, type LatLon } from '../engine/geo'
import { buildPath, directRoute, guessMinutes, positionAt, trackAt, errorAt, type Fix, type Route } from '../engine/path'
import { DAY, MIN } from '../engine/sun'
import { timeline, type Prayer } from '../engine/timeline'
import { airport, type Airport } from './airports'
import { localToUtc } from './clock'
import { findRoute } from './lookup'

export interface Saved {
  version: 1
  callsign?: string
  from: string
  to: string
  /** Planned take-off, UTC. */
  planned: number
  /** Real take-off, once the passenger has told us. */
  takeoff?: number
  minutes: number
  /** True when the flight time came from the ticket, so a route refresh must not change it. */
  ticketTime: boolean
  route: Route
  fix?: Fix
  prayed: { prayer: Prayer; at: number }[]
  savedAt: number
}

const KEY = 'flight'
// From leaving the gate to wheels up, and from wheels down to the gate.
const TAXI_OUT = 18
const TAXI_IN = 10

function load(): Saved | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return s?.version === 1 && airport(s.from) && airport(s.to) ? s : null
  } catch {
    return null
  }
}

class FlightStore {
  saved = $state.raw<Saved | null>(load())
  now = $state(Date.now())
  /** Moment chosen on the timeline, or null to follow the clock. */
  chosen = $state<number | null>(null)

  from = $derived(this.saved ? airport(this.saved.from)! : null)
  to = $derived(this.saved ? airport(this.saved.to)! : null)
  path = $derived.by(() => {
    const s = this.saved
    if (!s || !this.from || !this.to) return null
    return buildPath({ from: this.from.at, to: this.to.at, takeoff: s.takeoff ?? s.planned, minutes: s.minutes, route: s.route, fix: s.fix })
  })
  segments = $derived(this.path ? timeline(this.path) : [])
  /** The moment shown on screen, kept inside the flight. */
  at = $derived(this.path ? Math.max(this.path.start, Math.min(this.path.landing, this.chosen ?? this.now)) : 0)
  live = $derived(this.chosen === null)
  place = $derived(this.path ? positionAt(this.path, this.at) : null)
  track = $derived.by(() => {
    if (!this.path) return 0
    const f = this.saved?.fix
    return f?.track !== undefined && Math.abs(this.at - f.utc) < 5 * MIN ? f.track : trackAt(this.path, this.at)
  })
  error = $derived(this.path ? errorAt(this.path, this.at) : 0)
  gpsLive = $derived(this.saved?.fix?.source === 'gps' && Math.abs(this.at - this.saved.fix.utc) < 5 * MIN)

  constructor() {
    const tick = () => (this.now = Date.now())
    setInterval(tick, 10_000)
    document.addEventListener('visibilitychange', tick)
  }

  #write(next: Saved | null) {
    this.saved = next
    if (next) localStorage.setItem(KEY, JSON.stringify(next))
    else localStorage.removeItem(KEY)
  }

  async create(input: { from: Airport; to: Airport; date: string; depart: string; arrive?: string; callsign?: string }) {
    const { from, to, callsign } = input
    const gate = localToUtc(input.date, input.depart, from.tz)
    const planned = gate + TAXI_OUT * MIN
    const guess = guessMinutes(from.at, to.at)
    let ticket: number | undefined
    if (input.arrive) {
      // The ticket gives a clock time only, so pick the day that fits the distance best.
      const options = [-1, 0, 1, 2].map((d) => localToUtc(new Date(Date.parse(input.date) + d * DAY).toISOString().slice(0, 10), input.arrive!, to.tz))
      const flown = options.map((o) => (o - planned) / MIN - TAXI_IN).filter((m) => m > 20)
      const best = flown.sort((a, b) => Math.abs(a - guess) - Math.abs(b - guess))[0]
      if (best && best > guess * 0.6 && best < guess * 1.7) ticket = Math.round(best)
    }
    const found = await findRoute(from, to, planned, callsign)
    this.chosen = null
    this.#write({
      version: 1, callsign, from: from.iata, to: to.iata, planned, minutes: ticket ?? found.minutes ?? guess,
      ticketTime: ticket !== undefined, route: found.route, prayed: [], savedAt: Date.now(),
    })
  }

  /** Looks for a newer track. Leaves the flight alone once it is in the air. */
  async refresh(): Promise<boolean> {
    const s = this.saved
    if (!s || !this.from || !this.to || s.fix || !navigator.onLine) return false
    const found = await findRoute(this.from, this.to, s.planned, s.callsign)
    if (this.saved !== s) return false
    if (found.route.kind === 'direct') return s.route.kind === 'direct'
    this.#write({ ...s, route: found.route, minutes: s.ticketTime ? s.minutes : (found.minutes ?? s.minutes), savedAt: Date.now() })
    return true
  }

  setTakeoff(utc: number) {
    if (this.saved) this.#write({ ...this.saved, takeoff: utc, fix: undefined })
    this.chosen = null
  }

  setFix(fix: Fix) {
    if (this.saved) this.#write({ ...this.saved, fix })
    this.chosen = null
  }

  /** How far a position is from where the plane is expected to be now. */
  distanceFromExpected(at: LatLon): number {
    return this.path ? distanceKm(positionAt(this.path, Date.now()), at) : 0
  }

  divert(to: Airport) {
    const [s, path] = [this.saved, this.path]
    if (!s || !path || !this.from) return
    const now = Math.max(path.start, Math.min(path.landing, Date.now()))
    const here = positionAt(path, now)
    const flown = Math.round((now - path.start) / MIN)
    const left = Math.max(10, guessMinutes(here, to.at) - 10)
    const total = flown + left
    const before = path.points.slice(0, flown).filter((_, i) => i % 5 === 0).map(([lat, lon], i) => ({ f: (i * 5) / total, lat, lon }))
    const after = directRoute(here, to.at).points.map((p) => ({ ...p, f: (flown + p.f * left) / total }))
    this.#write({ ...s, to: to.iata, minutes: total, ticketTime: false, fix: undefined, takeoff: path.start, route: { kind: 'direct', points: [...before, ...after] } })
  }

  isPrayed(prayer: Prayer): boolean {
    return !!this.saved?.prayed.some((p) => p.prayer === prayer)
  }

  togglePrayed(prayer: Prayer) {
    const s = this.saved
    if (!s) return
    const prayed = this.isPrayed(prayer) ? s.prayed.filter((p) => p.prayer !== prayer) : [...s.prayed, { prayer, at: Date.now() }]
    this.#write({ ...s, prayed })
  }

  remove() {
    this.chosen = null
    this.#write(null)
  }
}

export const flight = new FlightStore()
