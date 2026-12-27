import north from './data/diyanet-north.json'
import zone from './data/isha16.json'
import { DAY, MIN, RAD, sunAt, wrap180, type Sun } from './sun'

/**
 * Prayer times for a point on the ground, following Diyanet's method. All values are UTC milliseconds.
 * `sunset` is the plain astronomical sunset, when Asr ends. `maghrib` is Diyanet's published time.
 */
export interface DayTimes {
  fajr: number
  sunrise: number
  dhuhr: number
  asr: number
  sunset: number
  maghrib: number
  isha: number
  /** Fajr or Isha is not the plain sun-angle time, because the sign is missing or Diyanet estimates it. */
  estimated: { fajr: boolean; isha: boolean; sun: boolean }
  /** The solar day these times belong to, counted from 1970 in local solar time. */
  day: number
}

export type Phase = 'fajr' | 'forenoon' | 'dhuhr' | 'asr' | 'sunset' | 'maghrib' | 'isha'

// Diyanet's fixed minutes (temkin). Fajr and Isha have none.
const TEMKIN = { sunrise: -7, dhuhr: 5, asr: 4, maghrib: 7 }
const HORIZON = -0.833
const FAJR = -18
// Diyanet never lets a day or a night be shorter than five hours.
const SHORTEST = 300
const LONGEST = 1140
const rows = north.rows
// Below this the plain sun angles match Diyanet. From the first table row up, its own tables are used.
const ANGLES_TO = 44
const TABLE_FROM = rows[0].lat
// Our own estimate near the pole in summer, so that Asr is not skipped where its sign comes too late.
const ASR_LEAST = 60
const sunCache = new Map<number, Sun>()

function sunOn(day: number): Sun {
  let s = sunCache.get(day)
  if (!s) {
    if (sunCache.size > 50) sunCache.clear()
    sunCache.set(day, (s = sunAt(day * DAY)))
  }
  return s
}

/** Minutes between solar noon and the moment the sun is at `alt`. NaN if it never gets there. */
function hourAngle(alt: number, lat: number, dec: number): number {
  const c = (Math.sin(alt * RAD) - Math.sin(lat * RAD) * Math.sin(dec * RAD)) / (Math.cos(lat * RAD) * Math.cos(dec * RAD))
  return Math.abs(c) > 1 ? NaN : (Math.acos(c) / RAD) * 4
}

/** Index of a day in the bundled table, which covers one 365-day year. */
function tableDay(day: number, shift = 0): number {
  const d = new Date(day * DAY)
  const start = Date.UTC(d.getUTCFullYear(), 0, 1) / DAY
  let n = day - start
  const leap = new Date(Date.UTC(d.getUTCFullYear(), 1, 29)).getUTCMonth() === 1
  if (leap && n >= 59) n--
  return (n + shift) % 365
}

/** Minutes from Fajr to sunrise and from Maghrib to Isha in Diyanet's tables. */
function tableGap(kind: 'fajr' | 'isha', lat: number, n: number): number {
  const last = rows.length - 1
  if (lat <= rows[0].lat) return rows[0][kind][n]
  if (lat >= rows[last].lat) return rows[last][kind][n]
  let i = 1
  while (rows[i].lat < lat) i++
  const f = (lat - rows[i - 1].lat) / (rows[i].lat - rows[i - 1].lat)
  return rows[i - 1][kind][n] * (1 - f) + rows[i][kind][n] * f
}

function ishaAngle(lat: number, lon: number): number {
  if (lat < 0 || lat >= 45) return -17
  // Each row of the grid lists the columns where the 16 degree area starts and stops.
  const row = zone.rows[Math.floor(lat / zone.step)]
  const x = Math.floor((wrap180(lon) + 180) / zone.step)
  let inside = false
  for (const edge of row) {
    if (edge > x) break
    inside = !inside
  }
  return inside ? -16 : -17
}

/** Times for the solar day around `utc` at this point, meaning the day whose noon is nearest. */
export function timesFor(utc: number, lat: number, lon: number): DayTimes {
  const offset = wrap180(lon) * 4 * MIN
  let day = Math.floor((utc + offset) / DAY)
  let sun = sunOn(day)
  let noon = day * DAY + DAY / 2 - offset - sun.eot * MIN
  const step = Math.round((utc - noon) / DAY)
  if (step) {
    day += step
    sun = sunOn(day)
    noon = day * DAY + DAY / 2 - offset - sun.eot * MIN
  }
  const { dec } = sun

  let half = hourAngle(HORIZON, lat, dec)
  if (Number.isNaN(half)) half = lat * dec > 0 ? 720 : 0
  const dhuhr = noon + TEMKIN.dhuhr * MIN
  let sunrise = noon + (TEMKIN.sunrise - half) * MIN
  let maghrib = noon + (TEMKIN.maghrib + half) * MIN
  // Diyanet limits each half of the day on its own, measured from Dhuhr.
  const limit = (ms: number) => Math.max((SHORTEST / 2) * MIN, Math.min((LONGEST / 2) * MIN, ms))
  const [morning, evening] = [dhuhr - sunrise, maghrib - dhuhr]
  const clamped = limit(morning) !== morning || limit(evening) !== evening
  if (clamped) {
    sunrise = dhuhr - limit(morning)
    maghrib = dhuhr + limit(evening)
  }
  const sunset = maghrib - TEMKIN.maghrib * MIN

  // Asr starts when a shadow has grown by the height of its object. Where the sun does not rise it starts
  // with Dhuhr, as in Diyanet's tables. Near the pole in summer the sun never gets low enough for it.
  const asrAlt = Math.atan(1 / (1 + Math.tan(Math.min(89.9, Math.abs(lat - dec)) * RAD))) / RAD
  const asrAngle = hourAngle(asrAlt, lat, dec)
  const asrBySun = Number.isNaN(asrAngle) ? Infinity : noon + (asrAngle + TEMKIN.asr) * MIN
  const asrLatest = clamped && lat * dec > 0 ? sunset - ASR_LEAST * MIN : sunset
  const asr = 90 - Math.abs(lat - dec) <= asrAlt ? dhuhr : Math.max(dhuhr, Math.min(asrLatest, asrBySun))

  // Gaps by sun angle, measured from Diyanet's sunrise and Maghrib.
  const angleFajr = (sunrise - (noon - hourAngle(FAJR, lat, dec) * MIN)) / MIN
  const angleIsha = (noon + hourAngle(ishaAngle(lat, lon), lat, dec) * MIN - maghrib) / MIN
  let fajrGap = angleFajr
  let ishaGap = angleIsha
  if (lat > ANGLES_TO) {
    // Ease from the sun angle to Diyanet's table so times do not jump.
    const w = Math.min(1, (lat - ANGLES_TO) / (TABLE_FROM - ANGLES_TO))
    const n = tableDay(day)
    fajrGap = angleFajr * (1 - w) + tableGap('fajr', lat, n) * w
    ishaGap = angleIsha * (1 - w) + tableGap('isha', lat, n) * w
    if (Number.isNaN(fajrGap)) fajrGap = tableGap('fajr', lat, n)
    if (Number.isNaN(ishaGap)) ishaGap = tableGap('isha', lat, n)
  } else {
    // Far south Diyanet prints nothing when twilight does not end. Our own estimate: the northern
    // table for the same latitude, half a year apart.
    if (clamped || !(fajrGap > 0)) fajrGap = tableGap('fajr', Math.abs(lat), tableDay(day, 182))
    if (clamped || !(ishaGap > 0)) ishaGap = tableGap('isha', Math.abs(lat), tableDay(day, 182))
  }

  return {
    fajr: sunrise - fajrGap * MIN,
    sunrise,
    dhuhr,
    asr,
    sunset,
    maghrib,
    isha: maghrib + ishaGap * MIN,
    estimated: {
      fajr: clamped || !(Math.abs(fajrGap - angleFajr) < 8),
      isha: clamped || !(Math.abs(ishaGap - angleIsha) < 12),
      sun: clamped,
    },
    day,
  }
}

export interface Moment {
  phase: Phase
  /** The start of this time is estimated. */
  estimated: boolean
  /** The end of this time is estimated. */
  endEstimated: boolean
  /** The night time nearest to this moment, Isha or Fajr, is estimated. */
  twilight: boolean
  /** Dhuhr and Asr begin together here, because the sun does not rise. Only with phase `asr`. */
  both: boolean
  /** The solar day the prayer belongs to. Isha after midnight belongs to the evening before. */
  day: number
}

/** Which prayer time is in at this moment at this point. */
export function phaseAt(utc: number, lat: number, lon: number): Moment {
  const t = timesFor(utc, lat, lon)
  const e = t.estimated
  const is = (phase: Phase, estimated: boolean, endEstimated: boolean, twilight = false, day = t.day): Moment =>
    ({ phase, estimated, endEstimated, twilight, both: phase === 'asr' && t.asr === t.dhuhr, day })
  if (utc < t.fajr) return is('isha', e.isha, e.fajr, e.fajr, t.day - 1)
  if (utc < t.sunrise) return is('fajr', e.fajr, e.sun, e.fajr)
  if (utc < t.dhuhr) return is('forenoon', e.sun, e.sun)
  if (utc < t.asr) return is('dhuhr', e.sun, e.sun)
  if (utc < t.sunset) return is('asr', e.sun, e.sun)
  if (utc < t.maghrib) return is('sunset', e.sun, e.sun)
  if (utc < t.isha) return is('maghrib', e.sun, e.isha, e.isha)
  return is('isha', e.isha, e.fajr, e.isha)
}
