import { positionAt, variant, type Path } from './path'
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
  /** How many times this same prayer, of the same day, has already come in on this flight. */
  nth: number
  /** The day the prayer belongs to, counted along the flight so that the date line does not change it. */
  day: number
  /** Dhuhr and Asr began together. */
  both: boolean
  /** Some part of this time is estimated. */
  estimated: boolean
  /** The phase may not happen at all if the plane is a little off the expected route. */
  uncertain: boolean
  at: LatLon
}

interface Raw {
  phase: Phase
  start: number
  end: number
  estimated: boolean
  nth: number
  day: number
  both: boolean
  /** Whether the first and last minute are estimated. */
  edges: [boolean, boolean]
  south: boolean
}

const PRAYERS = new Set<Phase>(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'])
export const isPrayer = (p: Phase): p is Prayer => PRAYERS.has(p)

/** The prayers whose time is in during a segment. */
export const prayersOf = (s: { phase: Phase; both: boolean }): Prayer[] => (s.both ? ['dhuhr', 'asr'] : isPrayer(s.phase) ? [s.phase] : [])

// A change that undoes itself this quickly comes from crossing a rule boundary, not from the sun.
const FLICKER = 10 * MIN
// Two paths that meet the same prayer further apart than this are not meeting the same one.
const SAME = 180 * MIN

function walk(path: Path): Raw[] {
  const out: Raw[] = []
  // Whole turns around the Earth since take-off. Without them the day would repeat at the date line.
  let turns = 0
  path.points.forEach(([lat, lon], i) => {
    const utc = path.start + i * MIN
    const before = path.points[i - 1]?.[1] ?? lon
    turns += Math.round((wrap180(lon - before) - (lon - before)) / 360)
    const now = phaseAt(utc, lat, lon)
    const { phase, estimated } = now
    const last = out.at(-1)
    if (last?.phase === phase) {
      last.end = utc + MIN
      last.estimated ||= estimated
      last.edges[1] = estimated
    } else {
      if (last) last.end = utc
      out.push({
        phase, start: utc, end: utc + MIN, estimated, nth: 0, day: now.day + turns,
        both: now.both && last?.phase !== 'dhuhr', edges: [estimated, estimated], south: lat < 0,
      })
    }
  })
  for (let i = 1; i < out.length - 1; ) {
    const [a, b, c] = [out[i - 1], out[i], out[i + 1]]
    const short = b.end - b.start < FLICKER
    const again = b.phase !== 'sunset' && out.slice(0, i).some((s) => s.phase === b.phase && s.day === b.day)
    // Once Maghrib is in, it stays in until the sun is really back up.
    const sunReturning = a.phase === 'maghrib' && b.phase === 'sunset'
    // In the far south the switch to our own estimate moves Fajr and Isha by up to two hours. What had begun stays in.
    const ruleChange = b.south && a.phase === c.phase && a.edges[1] !== b.edges[0]
    if (sunReturning || ruleChange || (short && (a.phase === c.phase || again))) {
      a.end = b.end
      a.edges[1] = b.edges[1]
      out.splice(i, 1)
      if (a.phase === c.phase) {
        a.end = c.end
        a.estimated ||= c.estimated
        a.edges[1] = c.edges[1]
        out.splice(i, 1)
      }
    } else i++
  }
  out.at(-1)!.end = path.landing
  const seen = new Map<string, number>()
  for (const s of out) {
    const key = `${s.phase} ${s.day}`
    s.nth = seen.get(key) ?? 0
    // Only name Dhuhr here if it has not had its own time on this flight.
    s.both &&= !seen.has(`dhuhr ${s.day}`) && !seen.has(key)
    seen.set(key, s.nth + 1)
  }
  return out
}

/** Every prayer time the plane passes through, worked out minute by minute along the path. */
export function timeline(path: Path): Segment[] {
  const main = walk(path)
  const others = [variant(path, 1, 0), variant(path, -1, 0), variant(path, 0, 1), variant(path, 0, -1)].map(walk)
  return main.map((s, i) => {
    // The start and the end are matched on their own, because a prayer can be interrupted on one path only.
    const range = (edge: 'start' | 'end') => {
      const found = others.flatMap((o) => {
        const near = o.filter((x) => x.phase === s.phase && x.day === s.day).map((x) => x[edge]).filter((x) => Math.abs(x - s[edge]) < SAME)
        return near.length ? [near.reduce((p, x) => (Math.abs(x - s[edge]) < Math.abs(p - s[edge]) ? x : p))] : []
      })
      return { low: Math.min(s[edge], ...found), high: Math.max(s[edge], ...found), found: found.length }
    }
    const [starts, ends] = [range('start'), range('end')]
    return {
      phase: s.phase, start: s.start, end: s.end, nth: s.nth, day: s.day, both: s.both, estimated: s.estimated,
      // A prayer that comes round again cannot begin before the one that came between.
      startRange: [Math.max(starts.low, main[i - 1]?.start ?? path.start), starts.high],
      endRange: [Math.max(ends.low, s.start), ends.high],
      uncertain: starts.found < others.length,
      at: positionAt(path, s.start),
    }
  })
}

export function segmentAt(segments: Segment[], utc: number): Segment | undefined {
  return segments.find((s) => utc >= s.start && utc < s.end) ?? (utc >= (segments.at(-1)?.end ?? Infinity) ? segments.at(-1) : undefined)
}
