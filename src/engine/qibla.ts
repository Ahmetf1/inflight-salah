import { bearing, distanceKm, MAKKAH, type LatLon } from './geo'
import { RAD, subsolar, wrap180 } from './sun'

export interface Qibla {
  /** Degrees clockwise from true north. */
  bearing: number
  /** Degrees clockwise from the direction of travel: 0 ahead, 90 right, -90 left. */
  relative: number
  /** Likely error either side, in degrees. */
  spread: number
  distanceKm: number
  /** Too uncertain to draw an arrow. */
  hidden: boolean
  /** So close to Makkah that the direction changes quickly. */
  near: boolean
}

// Wind can turn the nose about 10 degrees away from the direction of travel, sometimes 15.
const SPREAD_LIVE = 15
const SPREAD_ROUTE = 30
const HIDE_ABOVE = 38
const NEAR_KM = 300
// Half way around the Earth. Around the point opposite Makkah the direction changes as quickly as close to it.
const OPPOSITE_KM = Math.PI * 6371

export function qiblaFrom(at: LatLon, track: number, errorKm: number, live: boolean): Qibla {
  const km = distanceKm(at, MAKKAH)
  const b = bearing(at, MAKKAH)
  const pivot = Math.min(km, OPPOSITE_KM - km)
  const fromPosition = errorKm >= pivot ? 180 : Math.asin(errorKm / pivot) / RAD
  // The two errors have nothing to do with each other, so they do not simply add up.
  const spread = Math.min(180, Math.round(Math.hypot(live ? SPREAD_LIVE : SPREAD_ROUTE, fromPosition)))
  return { bearing: b, relative: wrap180(b - track), spread, distanceKm: km, hidden: spread > HIDE_ABOVE, near: km < NEAR_KM }
}

/** Direction as an hour on a clock face, with the nose of the plane at 12. */
export const clockHour = (relative: number): number => Math.round((((relative % 360) + 360) % 360) / 30) % 12 || 12

/** Where the sun is compared with the direction of travel, or null when it is down. */
export function sunFrom(at: LatLon, track: number, utc: number): { relative: number; altitude: number } | null {
  const s = subsolar(utc)
  const altitude = 90 - distanceKm(at, [s.lat, s.lon]) / (6371 * RAD)
  return altitude < 0 ? null : { relative: wrap180(bearing(at, [s.lat, s.lon]) - track), altitude }
}
