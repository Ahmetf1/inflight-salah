import { positionAt, routeError, variant, type Path } from './path'
import type { LatLon } from './geo'
import { MIN, wrap180 } from './sun'
import { phaseAt, type Phase } from './times'

export type Prayer = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha'

export interface Segment {
  phase: Phase
  start: number
  end: number
  /** Earliest and latest the start could be, given how well the position is known. */
  startRange: [number, number]
  endRange: [number, number]
  /** When this time is not in if the plane is a little off the expected route, although it is in on the route itself. */
  breaks: [number, number][]
  /** On a path a little off the expected one this time may not be in before this moment. Infinity: not at all. */
  late: number | null
  /** After Asr or Fajr has ended here: until when it may still be in on such a path. */
  still: number | null
  /** How many times this same prayer, of the same day, has already come in, before or during this flight. */
  nth: number
  /** The day the prayer belongs to, counted along the flight so that the date line does not change it. */
  day: number
  /** Dhuhr and Asr began together. */
  both: boolean
  /** The start of this time is estimated. */
  estimated: boolean
  /** The end of this time is estimated. */
  endEstimated: boolean
  /** The phase may not happen at all if the plane is a little off the expected route. */
  uncertain: boolean
  at: LatLon
}

interface Raw {
  phase: Phase
  start: number
  end: number
  estimated: boolean
  endEstimated: boolean
  nth: number
  day: number
  both: boolean
  /** Whether Isha or Fajr is estimated in the first and the last minute. */
  edges: [boolean, boolean]
  south: boolean
}

const ORDER: Prayer[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']
const PRAYERS = new Set<Phase>(ORDER)
export const isPrayer = (p: Phase): p is Prayer => PRAYERS.has(p)

/** The prayers whose time is in during a segment. */
export const prayersOf = (s: { phase: Phase; both: boolean }): Prayer[] => (s.both ? ['dhuhr', 'asr'] : isPrayer(s.phase) ? [s.phase] : [])

// A change that undoes itself this quickly comes from crossing a rule boundary, not from the sun.
const FLICKER = 10 * MIN
// Two paths that meet the same prayer further apart than this are not meeting the same one.
const SAME = 180 * MIN
// Shorter interruptions than this are not worth a warning.
const BREAK = 10 * MIN
// The switch to our own estimate in the far south moves Isha and Fajr by up to about this much.
const RULE_CHANGE = 180 * MIN
const POLAR = 80
const KM_PER_DEGREE = 111.2
const SUN_DEGREES_PER_MINUTE = 0.25

/**
 * Whole turns around the Earth since take-off, for every minute, and the minute at which a turn was put right.
 * Without them the day would repeat at the date line. Passing the pole on the left or on the right differs by
 * one turn, and so by one day. Where the plane may be on either side, count the way on which the next day comes:
 * a prayer called new by mistake is prayed twice, but one called old by mistake is missed. `around` is how far the
 * expected path goes around the Earth, in degrees east, for a path beside it.
 */
function turnsAlong(path: Path, around?: number): { turns: number[]; switchAt: number; around: number } {
  const { points } = path
  const steps = points.map(([, lon], i) => (i ? wrap180(lon - points[i - 1][1]) : 0))
  let sum = 0
  const turns = points.map(([, lon], i) => (sum += i ? Math.round((steps[i] - (lon - points[i - 1][1])) / 360) : 0))
  const top = points.reduce((best, [lat], i) => (Math.abs(lat) > Math.abs(points[best][0]) ? i : best), 0)
  const across = points.at(-1)![1] - points[0][1]
  const own = across + sum * 360
  const eitherSide = (90 - Math.abs(points[top][0])) * KM_PER_DEGREE <= routeError(path, top)
  const west = steps[top] + (steps[top + 1] ?? 0) < 0
  const wanted = around ?? (eitherSide && west ? own + 360 : own)
  const extra = Math.round((wanted - own) / 360)
  if (!extra) return { turns, switchAt: -1, around: wanted }
  // Close to the pole the plane is faster than the sun. Going west, the day there runs backwards until the plane
  // is slower again, and only then does the next day come. Going east, it runs through a whole night at once.
  let switchAt = top
  const way = extra > 0 ? 1 : -1
  while (switchAt > 0 && switchAt < points.length - 1 && Math.abs(points[switchAt][0]) > POLAR && Math.abs(steps[switchAt]) > SUN_DEGREES_PER_MINUTE) switchAt += way
  return { turns: turns.map((n, i) => (i < switchAt ? n : n + extra)), switchAt, around: wanted }
}

function walk(path: Path, way?: number): { segments: Raw[]; around: number } {
  const out: Raw[] = []
  const { turns, switchAt, around } = turnsAlong(path, way)
  path.points.forEach(([lat, lon], i) => {
    const utc = path.start + i * MIN
    const now = phaseAt(utc, lat, lon)
    const last = out.at(-1)
    if (last?.phase === now.phase) {
      last.end = utc + MIN
      last.estimated ||= now.estimated
      last.endEstimated = now.endEstimated
      last.edges[1] = now.twilight
    } else {
      if (last) last.end = utc
      out.push({
        phase: now.phase, start: utc, end: utc + MIN, estimated: now.estimated, endEstimated: now.endEstimated, nth: 0, day: now.day + turns[i],
        both: now.both, edges: [now.twilight, now.twilight], south: lat < 0,
      })
    }
  })
  for (let i = 1; i < out.length - 1; ) {
    const [a, b, c] = [out[i - 1], out[i], out[i + 1]]
    const length = b.end - b.start
    const again = b.phase !== 'sunset' && out.slice(0, i).some((s) => s.phase === b.phase && s.day === b.day)
    // Once Maghrib is in, it stays in until the sun is really back up.
    const sunReturning = a.phase === 'maghrib' && b.phase === 'sunset'
    // In the far south the switch between the sun's angle and our own estimate can undo Isha or Fajr for a while.
    // What had begun stays in.
    const undone = (a.phase === 'isha' && b.phase === 'maghrib') || (a.phase === 'fajr' && b.phase === 'isha')
    const ruleChange = b.south && undone && a.phase === c.phase && a.edges[1] !== b.edges[0] && length <= RULE_CHANGE
    if (sunReturning || ruleChange || (length < FLICKER && (a.phase === c.phase || again))) {
      a.end = b.end
      a.edges[1] = b.edges[1]
      out.splice(i, 1)
      if (a.phase === c.phase) {
        a.end = c.end
        a.estimated ||= c.estimated
        a.endEstimated = c.endEstimated
        a.edges[1] = c.edges[1]
        out.splice(i, 1)
      }
    } else i++
  }
  out.at(-1)!.end = path.landing
  // A time that is in while the day is put right belongs to the day in which it lasts longer.
  const right = path.start + switchAt * MIN
  const across = out.find((s) => switchAt > 0 && s.start < right && s.end > right)
  if (across && across.end - right > right - across.start) across.day += turns[switchAt] - turns[switchAt - 1]

  // Prayers whose time came in before take-off count as well, so they are not new when they come back.
  const seen = new Map<string, number>()
  const first = out[0]
  const earlier = { fajr: 0, forenoon: 1, dhuhr: 1, asr: 2, sunset: 3, maghrib: 3, isha: 4 }[first.phase]
  for (const p of ORDER) seen.set(`${p} ${first.day - 1}`, 1)
  for (const p of ORDER.slice(0, earlier)) seen.set(`${p} ${first.day}`, 1)
  // At take-off itself the two may have begun together.
  if (first.both) seen.delete(`dhuhr ${first.day}`)
  for (const s of out) {
    const key = `${s.phase} ${s.day}`
    s.nth = seen.get(key) ?? 0
    // Name Dhuhr with Asr if it has not had its own time before. Where the sun hardly rises, it can give way to Asr
    // within the same minute, and near the pole a new day can begin with Asr.
    s.both = s.phase === 'asr' && !seen.has(`dhuhr ${s.day}`) && !seen.has(key)
    if (s.both) seen.set(`dhuhr ${s.day}`, 1)
    seen.set(key, s.nth + 1)
  }
  return { segments: out, around }
}

/** Every prayer time the plane passes through, worked out minute by minute along the path. */
export function timeline(path: Path): Segment[] {
  const { segments: main, around } = walk(path)
  const others = [variant(path, 1, 0), variant(path, -1, 0), variant(path, 0, 1), variant(path, 0, -1)].map((p) => walk(p, around).segments)
  const same = (x: Raw, y: Raw) => x.phase === y.phase && x.day === y.day
  const out: Segment[] = []
  main.forEach((s, i) => {
    // The start and the end are matched on their own, because a prayer can be interrupted on one path only.
    const range = (edge: 'start' | 'end') => {
      const gap = (x: Raw, y: Raw) => Math.abs(x[edge] - y[edge])
      const found = others.flatMap((o) => {
        // When a prayer comes twice, each event of the other path belongs to the nearer one only.
        const near = o.filter((x) => same(x, s) && gap(x, s) < SAME && !main.some((m) => m !== s && same(m, s) && gap(x, m) < gap(x, s)))
        return near.length ? [near.reduce((p, x) => (gap(x, s) < gap(p, s) ? x : p))[edge]] : []
      })
      return { low: Math.min(s[edge], ...found), high: Math.max(s[edge], ...found), found: found.length }
    }
    const [starts, ends] = [range('start'), range('end')]
    // Landing is not when a prayer time ends, so the last one of another path does not count.
    const breaks = others.flatMap((o) =>
      o.slice(0, -1).filter((x) => same(x, s) && x.end > s.start && x.end < s.end)
        .map((x): [number, number] => [x.end, Math.min(s.end, o.find((y) => same(y, s) && y.start > x.end)?.start ?? s.end)]))
      .filter(([a, b]) => b - a >= BREAK).sort((x, y) => x[0] - y[0])
    // What such a path says about the moment at which this time begins here.
    let [late, still]: [number | null, number | null] = [null, null]
    const ending = s.phase === 'sunset' ? 'asr' : s.phase === 'forenoon' ? 'fajr' : null
    let later = 0
    if (s.start > path.start)
      for (const o of others) {
        // Morning can last for hours, so Fajr may also come in, or come back, on such a path meanwhile.
        if (ending === 'fajr' && main[i - 1].phase === ending)
          for (const x of o) if (same(x, main[i - 1]) && x.end > s.start && (x.start <= s.start || !main.slice(i).some((m) => same(m, x)))) still = Math.max(still ?? 0, x.end)
        const k = o.findIndex((x) => x.start <= s.start && x.end > s.start)
        if (k < 0 || o[k].phase === s.phase) continue
        const next = o.slice(k).find((x) => x.phase === s.phase)
        const ended = o.slice(0, k).findLast((x) => same(x, s))
        // There it may also have come and gone already.
        if (ended && s.start - ended.end < (next?.start ?? Infinity) - s.start) breaks.unshift([s.start, Math.min(s.end, next?.start ?? s.end)])
        else {
          const begins = next && next.start < s.end ? next.start : Infinity
          late = Math.max(late ?? 0, begins)
          if (Number.isFinite(begins) && begins - s.start >= SAME) later++
        }
        if (o[k].phase === ending && main[i - 1].phase === ending) still = Math.max(still ?? 0, o[k].end)
      }
    // Nothing begins before the time ahead of it, and a prayer that comes round again not before it had ended.
    const before = main.slice(0, i).findLast((m) => same(m, s))
    const latest = Math.max(starts.high, later && late && Number.isFinite(late) ? late : 0)
    out.push({
      phase: s.phase, start: s.start, end: s.end, nth: s.nth, day: s.day, both: s.both, estimated: s.estimated, endEstimated: s.endEstimated,
      startRange: [Math.max(starts.low, out[i - 1]?.startRange[0] ?? path.start, before?.end ?? 0), latest],
      endRange: [Math.max(ends.low, s.start), ends.high],
      breaks, late, still,
      uncertain: starts.found + later < others.length,
      at: positionAt(path, s.start),
    })
  })
  return out
}

export function segmentAt(segments: Segment[], utc: number): Segment | undefined {
  return segments.find((s) => utc >= s.start && utc < s.end) ?? (utc >= (segments.at(-1)?.end ?? Infinity) ? segments.at(-1) : undefined)
}
