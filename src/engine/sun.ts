export const DAY = 86_400_000
export const MIN = 60_000
export const RAD = Math.PI / 180

export interface Sun {
  /** Declination in degrees. */
  dec: number
  /** Equation of time in minutes: apparent solar time minus mean solar time. */
  eot: number
}

/** Low-precision solar position, good to about 0.01 degrees between 1950 and 2050. */
export function sunAt(utc: number): Sun {
  const d = utc / DAY - 10957.5
  const g = (357.529 + 0.98560028 * d) * RAD
  const q = 280.459 + 0.98564736 * d
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD
  const e = (23.439 - 0.00000036 * d) * RAD
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) / RAD
  return { dec: Math.asin(Math.sin(e) * Math.sin(l)) / RAD, eot: wrap180(q - ra) * 4 }
}

/** The point on Earth with the sun straight overhead. */
export function subsolar(utc: number): { lat: number; lon: number } {
  const { dec, eot } = sunAt(utc)
  const minutes = (((utc % DAY) + DAY) % DAY) / MIN
  return { lat: dec, lon: wrap180((720 - minutes - eot) / 4) }
}

/** The highest the sun gets on this day at a latitude, in degrees. Below zero it does not rise. */
export const sunHighest = (utc: number, lat: number): number => 90 - Math.abs(lat - subsolar(utc).lat)

export function wrap180(deg: number): number {
  return ((((deg + 180) % 360) + 360) % 360) - 180
}
