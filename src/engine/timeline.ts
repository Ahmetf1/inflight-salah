import { positionAt, variant, type Path } from './path'
import type { LatLon } from './geo'
import { MIN } from './sun'
import { phaseAt, type Phase } from './times'

export type Prayer = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha'

export interface Segment {
  phase: Phase
  start: number
  end: number
  /** Earliest and latest the start could be, given how well the position is known. */
  startRange: [number, number]
  endRange: [number, number]
  /** Shows how many times this phase has already come in on this flight. 0 is the first time. */
  nth: number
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
}

const PRAYERS = new Set<Phase>(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'])
export const isPrayer = (p: Phase): p is Prayer => PRAYERS.has(p)

// A change that undoes itself this quickly comes from crossing a rule boundary, not from the sun.
const FLICKER = 10 * MIN
// Two paths that meet the same prayer further apart than this are not meeting the same one.
const SAME = 180 * MIN

function walk(path: Path): Raw[] {
  const out: Raw[] = []
  path.points.forEach(([lat, lon], i) => {
    const utc = path.start + i * MIN
    const { phase, estimated } = phaseAt(utc, lat, lon)
    const last = out.at(-1)
    if (last?.phase === phase) {
      last.end = utc + MIN
      last.estimated ||= estimated
    } else {
      if (last) last.end = utc
      out.push({ phase, start: utc, end: utc + MIN, estimated, nth: 0 })
    }
  })
  for (let i = 1; i < out.length - 1; ) {
    const [a, b, c] = [out[i - 1], out[i], out[i + 1]]
    const short = b.end - b.start < FLICKER
    const again = b.phase !== 'sunset' && out.slice(0, i).some((s) => s.phase === b.phase)
    // Once Maghrib is in, it stays in until the sun is really back up.
    const sunReturning = a.phase === 'maghrib' && b.phase === 'sunset'
    if (sunReturning || (short && (a.phase === c.phase || again))) {
      a.end = b.end
      out.splice(i, 1)
      if (a.phase === c.phase) {
        a.end = c.end
        a.estimated ||= c.estimated
        out.splice(i, 1)
      }
    } else i++
  }
  out.at(-1)!.end = path.landing
  const seen = new Map<Phase, number>()
  for (const s of out) {
    s.nth = seen.get(s.phase) ?? 0
    seen.set(s.phase, s.nth + 1)
  }
  return out
}

/** Every prayer time the plane passes through, worked out minute by minute along the path. */
export function timeline(path: Path): Segment[] {
  const main = walk(path)
  const others = [variant(path, 1, 0), variant(path, -1, 0), variant(path, 0, 1), variant(path, 0, -1)].map(walk)
  return main.map((s) => {
    const found = others.flatMap((o) => {
      const near = o.filter((x) => x.phase === s.phase && Math.abs(x.start - s.start) < SAME)
      return near.length ? [near.reduce((p, x) => (Math.abs(x.start - s.start) < Math.abs(p.start - s.start) ? x : p))] : []
    })
    const range = (own: number, get: (x: Raw) => number): [number, number] => {
      const all = [own, ...found.map(get)]
      return [Math.min(...all), Math.max(...all)]
    }
    return {
      ...s,
      startRange: range(s.start, (x) => x.start),
      endRange: range(s.end, (x) => x.end),
      uncertain: found.length < others.length,
      at: positionAt(path, s.start),
    }
  })
}

export function segmentAt(segments: Segment[], utc: number): Segment | undefined {
  return segments.find((s) => utc >= s.start && utc < s.end) ?? (utc >= (segments.at(-1)?.end ?? Infinity) ? segments.at(-1) : undefined)
}
