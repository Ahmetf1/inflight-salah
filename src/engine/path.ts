import { between, bearing, distanceKm, fromVec, move, toVec, type LatLon, type Vec } from './geo'
import { MIN } from './sun'

/** A route shape: points with the share of the flight time at which they are reached. */
export interface Route {
  kind: 'track' | 'direct'
  points: { f: number; lat: number; lon: number }[]
  /** Date the track was flown, for `track` routes. */
  flown?: string
  /** The track belongs to the passenger's own flight number, not just to the same two airports. */
  sameFlight?: boolean
  /** The search for a track failed, so there may be one. */
  unchecked?: boolean
}

/** Something that tells us where the plane really is. */
export interface Fix {
  utc: number
  source: 'gps' | 'seatmap' | 'remaining'
  at?: LatLon
  /** Minutes to landing. */
  remaining?: number
  /** Direction of travel from GPS. */
  track?: number
}

export interface Plan {
  from: LatLon
  to: LatLon
  takeoff: number
  /** The passenger told us the real take-off time. */
  confirmed?: boolean
  minutes: number
  route: Route
  fix?: Fix
  /** Where the destination changed, when the route contains such a turn. */
  turn?: Turn
}

interface Turn {
  /** Minutes flown before the turn. */
  at: number
  /** What was already unknown about the position at that moment, in km. */
  km: number
  /** Direction across the old route, along which that error lies. */
  side: number
  slip: number
  slipFrom: number
}

/** A flight to one destination. After a change of destination `turn` holds the flight it replaced. */
export interface Leg {
  to: LatLon
  minutes: number
  route: Route
  fix?: Fix
  turn?: { utc: number; before: Leg }
}

/** The flight as one position per minute. */
export interface Path {
  start: number
  landing: number
  points: LatLon[]
  /** Index the position was last confirmed at, or 0. */
  known: number
  /** Typical position error in km between two known points, at its largest. */
  errorKm: number
  /** Minutes the plane may gain or lose for every minute flown since `slipFrom`. */
  slip: number
  slipFrom: number
  turn?: Turn
  /** The correction in the plan was used. A reading from before take-off is not. */
  corrected: boolean
}

// Mid-flight position error as a share of the distance, set between the middle and the worst fifth of
// 739 Turkish flights on 25 December 2026: real flights against the shortest path (5 to 12%), and
// against another flight on the same route that day (2 to 5%).
const ERROR_SHARE = { track: 0.04, direct: 0.08 }
const ERROR_LEAST_KM = 40
// Flights also run early or late as a whole, so the error does not vanish at the expected landing.
const SLIP = { track: 0.045, direct: 0.065 }
const SLIP_TIMED = 0.015
const KM_PER_MINUTE = 14
// No airliner is faster than this over a whole flight, so it gives the latest possible take-off.
const FASTEST_KM_PER_MINUTE = 19
const CLIMB_MINUTES = 4
// A position from longer than this before the expected take-off belongs to another flight.
const EARLY = 90 * MIN

export function directRoute(from: LatLon, to: LatLon): Route {
  const n = 120
  const points = Array.from({ length: n + 1 }, (_, i) => {
    const f = i / n
    const [lat, lon] = between(from, to, eased(f))
    return { f, lat, lon }
  })
  return { kind: 'direct', points }
}

/** Share of distance covered after a share of the time: slower at both ends. */
function eased(f: number): number {
  const r = 0.05
  const v = 1 / (1 - r)
  if (f < r) return (v * f * f) / (2 * r)
  if (f > 1 - r) return 1 - (v * (1 - f) * (1 - f)) / (2 * r)
  return v * (f - r / 2)
}

/** Rough gate-independent flight time. Westbound flights at middle latitudes meet headwinds. */
export function guessMinutes(from: LatLon, to: LatLon): number {
  const km = distanceKm(from, to) * 1.04
  const mid = between(from, to, 0.5)
  const east = Math.sin((bearing(mid, to) * Math.PI) / 180)
  const wind = Math.abs(mid[0]) > 25 ? 70 * east : 0
  return Math.round((km / (870 + wind)) * 60 + 20)
}

export function routeAt(route: Route, f: number): LatLon {
  const p = route.points
  if (f <= p[0].f) return [p[0].lat, p[0].lon]
  let i = 1
  while (i < p.length - 1 && p[i].f < f) i++
  const [a, b] = [p[i - 1], p[i]]
  const x = b.f === a.f ? 1 : Math.min(1, (f - a.f) / (b.f - a.f))
  return between([a.lat, a.lon], [b.lat, b.lon], x)
}

/** Length in km of the route after a share of the time. */
function lengthKm(route: Route, from: number): number {
  const points = route.points.filter((p) => p.f >= from)
  return points.reduce((sum, p, i) => (i ? sum + distanceKm([points[i - 1].lat, points[i - 1].lon], [p.lat, p.lon]) : 0), 0)
}

/**
 * The path of a flight whose destination may have changed on the way. The change is kept as a moment, and
 * the place follows from the flight before it, so a corrected take-off time moves the turn to the right place.
 */
export function flightPath(from: LatLon, takeoff: number, confirmed: boolean, leg: Leg): Path {
  const plan = { from, to: leg.to, takeoff, confirmed, fix: leg.fix }
  if (!leg.turn) return buildPath({ ...plan, minutes: leg.minutes, route: leg.route })
  const old = flightPath(from, takeoff, confirmed, leg.turn.before)
  const at = Math.max(1, Math.round((leg.turn.utc - old.start) / MIN))
  const utc = old.start + at * MIN
  const here = positionAt(old, utc)
  const left = Math.max(10, guessMinutes(here, leg.to) - 10)
  const minutes = at + left
  const flown = Array.from({ length: Math.ceil(at / 5) }, (_, i) => {
    const [lat, lon] = positionAt(old, old.start + i * 5 * MIN)
    return { f: (i * 5) / minutes, lat, lon }
  })
  const ahead = directRoute(here, leg.to).points.map((p) => ({ ...p, f: (at + p.f * left) / minutes }))
  return buildPath({
    ...plan, takeoff: old.start, minutes, route: { kind: 'direct', points: [...flown, ...ahead] },
    turn: { at, km: routeError(old, at), side: trackAt(old, utc) + 90, slip: old.slip, slipFrom: old.slipFrom },
  })
}

export function buildPath(plan: Plan): Path {
  const { route, minutes, turn } = plan
  let { takeoff, fix } = plan
  // After a change of destination the route may pass the same place twice, so look only at the new part.
  const from = turn ? turn.at / minutes : 0
  const slip = SLIP[route.kind]
  const base = Math.max(ERROR_LEAST_KM, ERROR_SHARE[route.kind] * lengthKm(route, from))
  if (fix?.at && !turn) {
    // A plane that is already this far away took off earlier than we thought.
    const latest = fix.utc - Math.round(distanceKm(plan.from, fix.at) / FASTEST_KM_PER_MINUTE + CLIMB_MINUTES) * MIN
    if (fix.utc <= takeoff && latest < takeoff - EARLY) fix = undefined
    else takeoff = Math.min(takeoff, latest)
  }
  if (!fix || fix.utc <= takeoff) {
    const n = Math.max(1, Math.round(minutes))
    const points = Array.from({ length: n + 1 }, (_, i) => routeAt(route, i / n))
    return { start: takeoff, landing: takeoff + n * MIN, points, known: 0, errorKm: base, slip: turn?.slip ?? slip, slipFrom: turn?.slipFrom ?? 0, turn, corrected: false }
  }

  // Find how far along the route the plane is, then carry its offset from the route forward,
  // fading to nothing at the destination.
  const flown = Math.max(1, Math.round((fix.utc - takeoff) / MIN))
  let f0: number
  let least = 1
  let off: Vec = [0, 0, 0]
  if (fix.at) {
    f0 = from
    let best = Infinity
    for (let i = 0; i <= 400; i++) {
      const f = from + ((1 - from) * i) / 400
      const d = distanceKm(routeAt(route, f), fix.at)
      if (d < best) [best, f0] = [d, f]
    }
    // Today's approach can come from another side, where the nearest point of the route is the airport itself.
    const km = distanceKm(fix.at, plan.to)
    if (km > 20) least = km / KM_PER_MINUTE + 5
    const [r, p] = [toVec(routeAt(route, f0)), toVec(fix.at)]
    off = [p[0] - r[0], p[1] - r[1], p[2] - r[2]]
  } else {
    const remaining = fix.remaining ?? 0
    const since = Math.max(0, flown - from * minutes)
    const byClock = from + ((1 - from) * since) / Math.max(1, since + remaining)
    // Without a confirmed take-off the plane may have left late, so meet the planned length halfway.
    f0 = plan.confirmed ? byClock : (byClock + Math.max(from, 1 - remaining / minutes)) / 2
  }
  const left = Math.max(1, Math.round(fix.remaining ?? Math.max(least, (1 - f0) * minutes)))
  const place = (f: number, w: number): LatLon => {
    const r = toVec(routeAt(route, f))
    return fromVec([r[0] + off[0] * w, r[1] + off[1] * w, r[2] + off[2] * w])
  }
  const points: LatLon[] = []
  // The moment of a turn is known, so only the parts before and after it are stretched.
  const turned = turn ? Math.min(turn.at, flown - 1) : 0
  for (let i = 0; i < flown; i++) points.push(place(i < turned ? (from * i) / turned : from + ((f0 - from) * (i - turned)) / (flown - turned), i / flown))
  for (let i = 0; i <= left; i++) points.push(place(f0 + ((1 - f0) * i) / left, 1 - i / left))
  return {
    start: takeoff,
    landing: takeoff + (flown + left) * MIN,
    points,
    // The time left says when the plane lands, but not how far to the side of the route it is.
    known: fix.at ? flown : 0,
    errorKm: fix.at ? base * Math.min(1, Math.sqrt(left / Math.max(60, minutes * (1 - from)))) : base,
    slip: fix.at ? slip : SLIP_TIMED,
    slipFrom: flown,
    turn: fix.at ? undefined : turn && { ...turn, at: turned },
    corrected: true,
  }
}

const clampIndex = (path: Path, i: number) => Math.max(0, Math.min(path.points.length - 1, i))

export function positionAt(path: Path, utc: number): LatLon {
  const x = clampIndex(path, (utc - path.start) / MIN)
  const i = Math.floor(x)
  return i >= path.points.length - 1 ? path.points[i] : between(path.points[i], path.points[i + 1], x - i)
}

/** Direction of travel in degrees from true north, averaged over about ten minutes. */
export function trackAt(path: Path, utc: number): number {
  const i = Math.round(clampIndex(path, (utc - path.start) / MIN))
  const [a, b] = [clampIndex(path, i - 5), clampIndex(path, i + 5)]
  return bearing(path.points[a], path.points[b])
}

const BASE_KM = 20

/** Error that was there when the destination changed: grows until then and fades towards the new one. */
function carriedError(path: Path, i: number): number {
  const { turn } = path
  if (!turn) return 0
  const x = i < turn.at ? 1 - i / turn.at : (i - turn.at) / Math.max(1, path.points.length - 1 - turn.at)
  return turn.km * Math.cos((Math.PI / 2) * Math.max(0, Math.min(1, x)))
}

/** Error from not knowing the exact route: none where the position is known, largest between. */
function ownError(path: Path, i: number): number {
  const end = path.points.length - 1
  if (path.turn && i <= path.turn.at) return 0
  const from = path.turn ? path.turn.at : i < path.known ? 0 : path.known
  const to = i < path.known ? path.known : end
  if (to <= from) return 0
  return path.errorKm * Math.sin(Math.PI * Math.max(0, Math.min(1, (i - from) / (to - from))))
}

const routeError = (path: Path, i: number) => Math.hypot(ownError(path, i), carriedError(path, i))

/** Minutes the plane may be ahead of or behind the expected position. */
const lag = (path: Path, i: number) => Math.max(routeError(path, i) / KM_PER_MINUTE, path.slip * Math.max(0, i - path.slipFrom))

/** Expected position error in km at a moment. */
export function errorAt(path: Path, utc: number): number {
  const i = clampIndex(path, (utc - path.start) / MIN)
  return BASE_KM + Math.max(routeError(path, i), lag(path, i) * KM_PER_MINUTE)
}

/** The same flight running ahead or behind (`along`), or off to one side (`across`), by the expected error. */
export function variant(path: Path, along: number, across: number): Path {
  if (along) {
    const points: LatLon[] = []
    for (let i = 0; ; i++) {
      const x = i + along * lag(path, i)
      points.push(positionAt(path, path.start + x * MIN))
      if (x >= path.points.length - 1) break
    }
    return { ...path, points, landing: path.start + Math.max(1, points.length - 1) * MIN }
  }
  const points = path.points.map((_, i) => {
    const t = path.start + i * MIN
    let p = positionAt(path, t)
    const [own, carried] = [ownError(path, i), carriedError(path, i)]
    if (own >= 1) p = move(p, trackAt(path, t) + (across > 0 ? 90 : -90), own)
    // Turning around does not bring the plane to the other side of where it was.
    if (carried >= 1) p = move(p, path.turn!.side + (across > 0 ? 0 : 180), carried)
    return p
  })
  return { ...path, points }
}
