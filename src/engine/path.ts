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

/** Where the plane was at some moment. */
export interface Seen {
  utc: number
  at: LatLon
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
  /** Positions from before the last correction, oldest first. The path passes through them. */
  trail?: Seen[]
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
  trail?: Seen[]
  turn?: { utc: number; before: Leg }
}

/** The flight as one position per minute. */
export interface Path {
  start: number
  landing: number
  points: LatLon[]
  /** Minutes at which the position was confirmed. */
  known: number[]
  /** Typical position error in km halfway along a flight of `span` minutes without any confirmed position. */
  errorKm: number
  span: number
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
// Planes hardly ever leave this early, so a position that needs it belongs to another flight.
const EARLY = 30 * MIN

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
  const plan = { from, to: leg.to, takeoff, confirmed, fix: leg.fix, trail: leg.trail }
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
    turn: { at, km: routeError(old, at), side: trackAt(old, utc) + 90, slip: Math.max(old.slip, SLIP.direct), slipFrom: old.slipFrom },
  })
}

/** Share of the flight time, from `least` on, at which the route comes closest to a place. */
function nearestShare(route: Route, at: LatLon, least: number): number {
  let [best, share] = [Infinity, least]
  for (let i = 0; i <= 400; i++) {
    const f = least + ((1 - least) * i) / 400
    const d = distanceKm(routeAt(route, f), at)
    if (d < best) [best, share] = [d, f]
  }
  return share
}

/** Value at `x` on a line through points sorted by their first number. */
function along<T>(points: [number, T][], x: number, mix: (a: T, b: T, share: number) => T): T {
  let i = 1
  while (i < points.length - 1 && points[i][0] <= x) i++
  const [[a, p], [b, q]] = [points[i - 1], points[i]]
  return mix(p, q, b === a ? 1 : Math.max(0, Math.min(1, (x - a) / (b - a))))
}
const mixNumber = (a: number, b: number, w: number) => a + (b - a) * w
const mixVec = (a: Vec, b: Vec, w: number): Vec => [mixNumber(a[0], b[0], w), mixNumber(a[1], b[1], w), mixNumber(a[2], b[2], w)]

export function buildPath(plan: Plan): Path {
  const { route, minutes, turn } = plan
  let { takeoff, fix } = plan
  const trail = (plan.trail ?? []).filter((p) => p.utc > takeoff)
  // After a change of destination the route may pass the same place twice, so look only at the new part.
  const from = turn ? turn.at / minutes : 0
  const span = minutes * (1 - from)
  const slip = SLIP[route.kind]
  const errorKm = Math.max(ERROR_LEAST_KM, ERROR_SHARE[route.kind] * lengthKm(route, from))
  if (fix && !turn) {
    // A plane that is already this far away took off earlier than we thought.
    const latest = (p: Seen) => p.utc - Math.round(distanceKm(plan.from, p.at) / FASTEST_KM_PER_MINUTE + CLIMB_MINUTES) * MIN
    const here = fix.at && latest({ utc: fix.utc, at: fix.at })
    if (here !== undefined && fix.utc <= takeoff && here < takeoff - EARLY) fix = undefined
    else takeoff = Math.min(takeoff, here ?? Infinity, ...trail.map(latest))
  }
  if (!fix || fix.utc <= takeoff) {
    const n = Math.max(1, Math.round(minutes))
    const points = Array.from({ length: n + 1 }, (_, i) => routeAt(route, i / n))
    return { start: takeoff, landing: takeoff + n * MIN, points, known: [], errorKm, span, slip: turn?.slip ?? slip, slipFrom: turn?.slipFrom ?? 0, turn, corrected: false }
  }

  // The confirmed positions, newest first. An older one that the plane cannot have come from was wrong.
  const minute = (utc: number) => Math.max(1, Math.floor((utc - takeoff) / MIN))
  const flown = fix.at ? minute(fix.utc) : Math.max(1, Math.round((fix.utc - takeoff) / MIN))
  const places: { i: number; at: LatLon }[] = fix.at ? [{ i: flown, at: fix.at }] : []
  for (const p of trail.toReversed()) {
    const [i, next] = [minute(p.utc), places.at(-1)]
    if (i <= (turn?.at ?? 0) || i >= (next?.i ?? flown)) continue
    if (!next || distanceKm(p.at, next.at) < FASTEST_KM_PER_MINUTE * (next.i - i + 1)) places.push({ i, at: p.at })
  }
  places.reverse()

  // Find how far along the route each of them is, and carry its offset from the route on to the next one.
  // After the last one the offset fades to nothing at the destination.
  // The moment of a turn is known, so only the parts before and after it are stretched.
  const turned = turn ? Math.min(turn.at, (places[0]?.i ?? flown) - 1) : 0
  const shares: [number, number][] = [[0, 0], [turned, from]]
  const offsets: [number, Vec][] = [[0, [0, 0, 0]]]
  let share = from
  for (const { i, at } of places) {
    share = nearestShare(route, at, share)
    const [r, p] = [toVec(routeAt(route, share)), toVec(at)]
    shares.push([i, share])
    offsets.push([i, [p[0] - r[0], p[1] - r[1], p[2] - r[2]]])
  }
  let left: number
  if (fix.at) {
    // Today's approach can come from another side, where the nearest point of the route is the airport itself.
    const km = distanceKm(fix.at, plan.to)
    left = Math.max(km > 20 ? km / KM_PER_MINUTE + 5 : 1, (1 - share) * minutes)
  } else {
    left = fix.remaining ?? 0
    const since = flown - (places.at(-1)?.i ?? turned)
    const byClock = share + ((1 - share) * since) / Math.max(1, since + left)
    // Without a confirmed take-off the plane may have left late, so meet the planned length halfway.
    shares.push([flown, plan.confirmed || places.length ? byClock : (byClock + Math.max(from, 1 - left / minutes)) / 2])
  }
  left = Math.max(1, Math.round(left))
  shares.push([flown + left, 1])
  offsets.push([flown + left, [0, 0, 0]])
  const points = Array.from({ length: flown + left + 1 }, (_, i) => {
    const [r, off] = [toVec(routeAt(route, along(shares, i, mixNumber))), along(offsets, i, mixVec)]
    return fromVec([r[0] + off[0], r[1] + off[1], r[2] + off[2]])
  })
  return {
    start: takeoff,
    landing: takeoff + (flown + left) * MIN,
    points,
    // The time left says when the plane lands, but not how far to the side of the route it is.
    known: places.map((p) => p.i),
    errorKm,
    span,
    slip: fix.at ? slip : SLIP_TIMED,
    slipFrom: flown,
    turn: places.length ? undefined : turn && { ...turn, at: turned },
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
  if (path.turn && i <= path.turn.at) return 0
  const a = path.known.findLast((k) => k <= i) ?? path.turn?.at ?? 0
  const b = path.known.find((k) => k > i) ?? path.points.length - 1
  if (b <= a) return 0
  return path.errorKm * Math.min(1, Math.sqrt((b - a) / path.span)) * Math.sin(Math.PI * Math.max(0, Math.min(1, (i - a) / (b - a))))
}

/** How far to the side of the path the plane may be, in km. */
export const routeError = (path: Path, i: number) => Math.hypot(ownError(path, i), carriedError(path, i))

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
