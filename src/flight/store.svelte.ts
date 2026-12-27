import { distanceKm, type LatLon } from '../engine/geo'
import { errorAt, flightPath, guessMinutes, positionAt, trackAt, type Fix, type Leg, type Path, type Route } from '../engine/path'
import { DAY, MIN } from '../engine/sun'
import { prayersOf, timeline, type Prayer, type Segment } from '../engine/timeline'
import { read, write } from '../storage'
import { airport, type Airport } from './airports'
import { localToUtc } from './clock'
import { findRoute } from './lookup'

interface SavedLeg {
  to: string
  /** Flight time and route are not used after a change of destination. They then follow from `turn`. */
  minutes: number
  route: Route
  fix?: Fix
  /** Corrections from before `fix`, oldest first. */
  trail?: Fix[]
  turn?: { utc: number; before: SavedLeg }
}

export interface Saved extends SavedLeg {
  version: 1
  callsign?: string
  from: string
  /** Planned take-off, UTC. */
  planned: number
  /** Real take-off, once the passenger has told us. */
  takeoff?: number
  /** True when the flight time came from the ticket, so a route refresh must not change it. */
  ticketTime: boolean
  /** Ticks belong to a prayer of one day, so the next day's prayer starts unticked. */
  prayed: { prayer: Prayer; day: number; at: number }[]
  savedAt: number
}

const KEY = 'flight'
// From leaving the gate to wheels up, and from wheels down to the gate.
const TAXI_OUT = 18
const TAXI_IN = 10
// How long after the expected landing the plane may still be in the air.
const LATE = 6 * 60 * MIN
// Earlier GPS positions are kept this far apart, which is enough to know the way the plane has come.
const TRAIL_GAP = 10 * MIN

function parse(text: string | null): Saved | null {
  try {
    const s = JSON.parse(text ?? 'null')
    return s?.version === 1 && airport(s.from) && airport(s.to) ? s : null
  } catch {
    return null
  }
}

const legOf = (s: SavedLeg): Leg => ({
  to: airport(s.to)!.at, minutes: s.minutes, route: s.route, fix: s.fix, trail: s.trail, turn: s.turn && { utc: s.turn.utc, before: legOf(s.turn.before) },
})

/** The last correction, also one from before a change of destination. */
const lastFix = (s: SavedLeg): Fix | undefined => s.fix ?? (s.turn && lastFix(s.turn.before))

class FlightStore {
  #text = read(KEY)
  saved = $state.raw<Saved | null>(parse(this.#text))
  now = $state(Date.now())
  /** Moment chosen on the timeline, or null to follow the clock. */
  chosen = $state<number | null>(null)

  from = $derived(this.saved ? airport(this.saved.from)! : null)
  to = $derived(this.saved ? airport(this.saved.to)! : null)
  path = $derived(this.saved ? this.pathFrom(this.saved.takeoff ?? this.saved.planned) : null)
  segments = $derived(this.path ? timeline(this.path) : [])
  /** The moment shown on screen, kept inside the flight. */
  at = $derived(this.path ? Math.max(this.path.start, Math.min(this.path.landing, this.chosen ?? this.now)) : 0)
  live = $derived(this.chosen === null)
  /** The expected landing has passed. The plane may have landed, or it may be running late. */
  overdue = $derived(!!this.path && this.now > this.path.landing)
  over = $derived(!!this.path && this.now > this.path.landing + LATE)
  place = $derived(this.path ? positionAt(this.path, this.at) : null)
  track = $derived.by(() => {
    if (!this.path) return 0
    const f = this.fix
    return f?.track !== undefined && Math.abs(this.at - f.utc) < 5 * MIN ? f.track : trackAt(this.path, this.at)
  })
  error = $derived(this.path ? errorAt(this.path, this.at) : 0)
  /** The correction in use. One that does not fit this flight is left out. */
  fix = $derived(this.path?.corrected ? this.saved?.fix : undefined)
  /** The passenger has told us when the plane took off, or has corrected the position since the planned take-off. */
  timed = $derived(!!this.saved && (this.saved.takeoff !== undefined || (lastFix(this.saved)?.utc ?? 0) > this.saved.planned))
  /** The estimate still goes back to a correction from before the change of destination. */
  fixedBefore = $derived(!!this.path && !!this.saved?.turn && !this.fix && (lastFix(this.saved)?.utc ?? 0) > this.path.start)
  gpsLive = $derived(this.fix?.source === 'gps' && Math.abs(this.at - this.fix.utc) < 5 * MIN)
  /** A newer track may still be loaded: nothing is known yet from the flight itself. */
  canRefresh = $derived(!!this.path && !this.fix && !this.saved!.turn && this.now < this.path.start)

  constructor() {
    const tick = () => (this.now = Date.now())
    setInterval(tick, 10_000)
    document.addEventListener('visibilitychange', () => {
      tick()
      this.#sync()
    })
    addEventListener('storage', () => this.#sync())
  }

  pathFrom(takeoff: number): Path | null {
    return this.saved && this.from ? flightPath(this.from.at, takeoff, this.saved.takeoff !== undefined, legOf(this.saved)) : null
  }

  /** Takes over what another tab has saved. */
  #sync() {
    const text = read(KEY)
    if (text === this.#text) return
    this.#text = text
    this.now = Date.now()
    this.saved = parse(text)
  }

  #write(next: Saved | null) {
    // A take-off "just now" must not lie ahead of the last tick of the clock.
    this.now = Date.now()
    this.saved = next
    write(KEY, next && JSON.stringify(next))
    this.#text = read(KEY)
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

  /** Looks for a newer track. Leaves the flight alone once it may be in the air. False if the search failed. */
  async refresh(): Promise<boolean> {
    const s = this.saved
    if (!s || !this.from || !this.to || !this.canRefresh) return false
    const found = await findRoute(this.from, this.to, s.takeoff ?? s.planned, s.callsign)
    if (this.saved !== s || found.route.unchecked) return false
    // A track that is no longer offered is still better than the shortest path.
    if (found.route.kind === 'track' || s.route.unchecked)
      this.#write({ ...s, route: found.route, minutes: s.ticketTime ? s.minutes : (found.minutes ?? s.minutes), savedAt: Date.now() })
    return true
  }

  setTakeoff(utc: number) {
    const s = this.saved
    // A correction made after this take-off still holds.
    if (s) this.#write({ ...s, takeoff: utc, fix: s.fix && s.fix.utc > utc ? s.fix : undefined })
    this.chosen = null
  }

  setFix(fix: Fix) {
    const s = this.saved
    if (!s) return
    let trail = s.trail ?? []
    if (this.fix) {
      const [a, b] = trail.slice(-2)
      const dense = a?.source === 'gps' && b?.source === 'gps' && b.utc - a.utc < TRAIL_GAP
      trail = [...(dense ? trail.slice(0, -1) : trail), this.fix]
    }
    this.#write({ ...s, fix, trail })
    this.chosen = null
  }

  /** Goes back to the correction before this one. */
  undoFix() {
    const s = this.saved
    if (!s) return
    const old = s.trail?.at(-1)
    this.#write({ ...s, fix: old && { ...old, source: old.source ?? 'seatmap' }, trail: s.trail?.slice(0, -1) })
    this.chosen = null
  }

  /** GPS shows the phone at the departure airport, so a position from before the planned take-off came from another flight. */
  notLeftYet() {
    const s = this.saved
    if (s?.fix && !s.turn && s.fix.utc <= s.planned) this.#write({ ...s, fix: undefined, trail: undefined })
  }

  /** How far a position is from the expected one in km, if that is more than a different route or a delay explains. */
  tooFar(at: LatLon): number | null {
    if (!this.path) return null
    const beside = Math.min(...this.path.points.map((p) => distanceKm(p, at)))
    const km = distanceKm(positionAt(this.path, this.now), at)
    return beside > (this.saved!.route.kind === 'track' ? 450 : 700) || km > (this.timed ? 1200 : 2200) ? km : null
  }

  divert(to: Airport) {
    const s = this.saved
    if (!s) return
    const { to: old, minutes, route, fix, trail, turn } = s
    this.#write({
      ...s, to: to.iata, minutes: 0, route: { kind: 'direct', points: [] }, fix: undefined, trail: undefined, ticketTime: false,
      turn: { utc: Date.now(), before: { to: old, minutes, route, fix, trail, turn } },
    })
    this.chosen = null
  }

  isPrayed(segment: Segment): boolean {
    const prayers = prayersOf(segment)
    return prayers.length > 0 && prayers.every((x) => this.saved?.prayed.some((p) => p.prayer === x && p.day === segment.day))
  }

  togglePrayed(segment: Segment) {
    const s = this.saved
    if (!s) return
    const prayers = prayersOf(segment)
    const others = s.prayed.filter((p) => !(prayers.includes(p.prayer) && p.day === segment.day))
    const added = this.isPrayed(segment) ? [] : prayers.map((prayer) => ({ prayer, day: segment.day, at: Date.now() }))
    this.#write({ ...s, prayed: [...others, ...added] })
  }

  remove() {
    this.chosen = null
    this.#write(null)
  }
}

export const flight = new FlightStore()
