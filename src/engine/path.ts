import { between, bearing, distanceKm, fromVec, move, toVec, type LatLon, type Vec } from './geo'
import { MIN } from './sun'

/** A route shape: points with the share of the flight time at which they are reached. */
export interface Route {
  kind: 'track' | 'direct'
  points: { f: number; lat: number; lon: number }[]
  /** Date the track was flown, for `track` routes. */
  flown?: string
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
  minutes: number
  route: Route
  fix?: Fix
}

/** The flight as one position per minute. */
export interface Path {
  start: number
  landing: number
  points: LatLon[]
  /** Index the position was last confirmed at, or 0. */
  known: number
  /** Typical position error in km, at its largest. */
  errorKm: number
}

// Mid-flight position error as a share of the distance, set between the middle and the worst fifth of
// 739 Turkish flights on 25 December 2026: real flights against the shortest path (5 to 12%), and
// against another flight on the same route that day (2 to 5%).
const ERROR_SHARE = { track: 0.035, direct: 0.07 }
const ERROR_LEAST_KM = 40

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

export function buildPath(plan: Plan): Path {
  const { route, takeoff, minutes, fix } = plan
  const base = Math.max(ERROR_LEAST_KM, ERROR_SHARE[route.kind] * distanceKm(plan.from, plan.to))
  if (!fix || fix.utc <= takeoff) {
    const n = Math.max(1, Math.round(minutes))
    const points = Array.from({ length: n + 1 }, (_, i) => routeAt(route, i / n))
    return { start: takeoff, landing: takeoff + n * MIN, points, known: 0, errorKm: base }
  }

  // Find how far along the route the plane is, then carry its offset from the route forward,
  // fading to nothing at the destination.
  const flown = Math.max(1, Math.round((fix.utc - takeoff) / MIN))
  let f0: number
  let off: Vec = [0, 0, 0]
  if (fix.at) {
    f0 = 0
    let best = Infinity
    for (let i = 0; i <= 400; i++) {
      const d = distanceKm(routeAt(route, i / 400), fix.at)
      if (d < best) [best, f0] = [d, i / 400]
    }
    const [r, p] = [toVec(routeAt(route, f0)), toVec(fix.at)]
    off = [p[0] - r[0], p[1] - r[1], p[2] - r[2]]
  } else {
    f0 = Math.max(0, 1 - (fix.remaining ?? 0) / minutes)
  }
  const left = Math.max(1, Math.round(fix.remaining ?? (1 - f0) * minutes))
  const place = (f: number, w: number): LatLon => {
    const r = toVec(routeAt(route, f))
    return fromVec([r[0] + off[0] * w, r[1] + off[1] * w, r[2] + off[2] * w])
  }
  const points: LatLon[] = []
  for (let i = 0; i < flown; i++) points.push(place((f0 * i) / flown, i / flown))
  for (let i = 0; i <= left; i++) points.push(place(f0 + ((1 - f0) * i) / left, 1 - i / left))
  return {
    start: takeoff,
    landing: takeoff + (flown + left) * MIN,
    points,
    known: flown,
    errorKm: base * Math.min(1, Math.sqrt(left / Math.max(60, minutes))) * (fix.at ? 1 : 1.2),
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

/** Expected position error in km at a moment: none where the position is known, largest between. */
export function errorAt(path: Path, utc: number): number {
  const i = (utc - path.start) / MIN
  const end = path.points.length - 1
  const from = i < path.known ? 0 : path.known
  const to = i < path.known ? path.known : end
  if (to <= from) return 20
  const u = Math.max(0, Math.min(1, (i - from) / (to - from)))
  return 20 + path.errorKm * Math.sin(Math.PI * u)
}

/** The same flight with the plane ahead or behind, or to one side, by the expected error. */
export function variant(path: Path, along: number, across: number): Path {
  const points = path.points.map((_, i) => {
    const t = path.start + i * MIN
    const p = positionAt(path, t)
    const dir = trackAt(path, t)
    const km = errorAt(path, t) - 20
    if (km < 1) return p
    return move(p, dir + (along ? (along > 0 ? 0 : 180) : across > 0 ? 90 : -90), km)
  })
  return { ...path, points }
}
