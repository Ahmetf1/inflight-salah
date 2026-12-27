import { MIN } from '../engine/sun'

/** Minutes a time zone is ahead of UTC at a moment. */
function zoneOffset(utc: number, tz: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    }).formatToParts(utc).map((x) => [x.type, +x.value]),
  )
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(utc / 1000) * 1000) / MIN)
}

/** UTC time for a local date ("2026-12-28") and time ("13:35") in a time zone. */
export function localToUtc(date: string, time: string, tz: string): number {
  const wall = Date.parse(`${date}T${time}Z`)
  const first = wall - zoneOffset(wall, tz) * MIN
  return wall - zoneOffset(first, tz) * MIN
}

export function utcToLocal(utc: number, tz: string): { date: string; time: string } {
  const iso = new Date(utc + zoneOffset(utc, tz) * MIN).toISOString()
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) }
}
