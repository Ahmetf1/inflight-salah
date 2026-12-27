import { RAD, wrap180 } from './sun'

export type LatLon = [number, number]
export type Vec = [number, number, number]

const EARTH_KM = 6371
export const MAKKAH: LatLon = [21.4225, 39.8262]

export function toVec([lat, lon]: LatLon): Vec {
  const c = Math.cos(lat * RAD)
  return [c * Math.cos(lon * RAD), c * Math.sin(lon * RAD), Math.sin(lat * RAD)]
}

export function fromVec([x, y, z]: Vec): LatLon {
  return [Math.atan2(z, Math.hypot(x, y)) / RAD, Math.atan2(y, x) / RAD]
}

function angle(a: Vec, b: Vec): number {
  const cross = Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
  return Math.atan2(cross, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])
}

export function distanceKm(a: LatLon, b: LatLon): number {
  return angle(toVec(a), toVec(b)) * EARTH_KM
}

/** Point a fraction `f` of the way along the shortest path from a to b. */
export function between(a: LatLon, b: LatLon, f: number): LatLon {
  const u = toVec(a)
  const v = toVec(b)
  const w = angle(u, v)
  if (w < 1e-9) return a
  const p = Math.sin((1 - f) * w) / Math.sin(w)
  const q = Math.sin(f * w) / Math.sin(w)
  return fromVec([p * u[0] + q * v[0], p * u[1] + q * v[1], p * u[2] + q * v[2]])
}

/** Direction from a to b along the shortest path, in degrees clockwise from true north. */
export function bearing(a: LatLon, b: LatLon): number {
  const [la, lb] = [a[0] * RAD, b[0] * RAD]
  const d = (b[1] - a[1]) * RAD
  const deg = Math.atan2(Math.sin(d) * Math.cos(lb), Math.cos(la) * Math.sin(lb) - Math.sin(la) * Math.cos(lb) * Math.cos(d)) / RAD
  return (deg + 360) % 360
}

/** Point reached from p after `km` in direction `deg`. */
export function move(p: LatLon, deg: number, km: number): LatLon {
  const d = km / EARTH_KM
  const [la, b] = [p[0] * RAD, deg * RAD]
  const lat = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b))
  const lon = p[1] * RAD + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(lat))
  return [lat / RAD, wrap180(lon / RAD)]
}
