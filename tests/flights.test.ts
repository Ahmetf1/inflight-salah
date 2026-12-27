import { describe, expect, it } from 'vitest'
import { bearing, distanceKm, MAKKAH, type LatLon } from '../src/engine/geo'
import { buildPath, directRoute, positionAt, trackAt, errorAt, type Plan } from '../src/engine/path'
import { qiblaFrom } from '../src/engine/qibla'
import { MIN } from '../src/engine/sun'
import { timeline } from '../src/engine/timeline'
import { phaseAt, timesFor } from '../src/engine/times'

const A = {
  IST: [41.2753, 28.7519], JFK: [40.6413, -73.7781], LAX: [33.9416, -118.4085], SFO: [37.6213, -122.379],
  LHR: [51.47, -0.4543], DXB: [25.2532, 55.3657], NRT: [35.772, 140.3929], JNB: [-26.1367, 28.241],
  SYD: [-33.9399, 151.1753], JED: [21.6796, 39.1565],
} satisfies Record<string, LatLon>

const plan = (from: keyof typeof A, to: keyof typeof A, takeoff: string, minutes: number): Plan => ({
  from: A[from], to: A[to], takeoff: Date.parse(takeoff), minutes, route: directRoute(A[from], A[to]),
})
const run = (p: Plan) => {
  const path = buildPath(p)
  return { path, segments: timeline(path) }
}
const phases = (p: Plan) => run(p).segments.map((s) => s.phase)

describe('prayer times along a moving flight', () => {
  it('covers the whole flight without gaps', () => {
    for (const p of [plan('IST', 'LAX', '2026-12-25T11:00Z', 877), plan('DXB', 'SFO', '2027-03-21T05:00Z', 976)]) {
      const { path, segments } = run(p)
      expect(segments[0].start).toBe(path.start)
      expect(segments.at(-1)!.end).toBe(path.landing)
      segments.slice(1).forEach((s, i) => expect(s.start).toBe(segments[i].end))
    }
  })

  it('New York to Istanbul: Fajr lasts about half as long as a fixed timetable says', () => {
    const { segments } = run(plan('JFK', 'IST', '2026-12-26T00:00Z', 570))
    const fajr = segments.find((s) => s.phase === 'fajr')!
    const real = (fajr.end - fajr.start) / MIN
    const fixed = (timesFor(fajr.start, ...fajr.at).sunrise - fajr.start) / MIN
    expect(fixed).toBeGreaterThan(110)
    expect(real).toBeGreaterThan(50)
    expect(real).toBeLessThan(70)
  })

  it('Istanbul to New York: Maghrib retreats ahead of the plane', () => {
    const { path, segments } = run(plan('IST', 'JFK', '2027-02-15T12:58Z', 660))
    const now = path.start + 180 * MIN
    const fixed = timesFor(now, ...positionAt(path, now)).maghrib - now
    const real = segments.find((s) => s.phase === 'maghrib')!.start - now
    expect(real / fixed).toBeGreaterThan(3)
  })

  it('a prayer never ends later than the plain event below the plane', () => {
    const { path, segments } = run(plan('IST', 'JFK', '2027-02-15T12:58Z', 660))
    const asr = segments.find((s) => s.phase === 'asr')!
    expect(timesFor(asr.end, ...positionAt(path, asr.end)).sunset).toBeLessThanOrEqual(asr.end)
  })

  it('London to San Francisco: Asr comes back after Maghrib', () => {
    expect(phases(plan('LHR', 'SFO', '2026-12-27T14:00Z', 660)).slice(0, 4)).toEqual(['asr', 'sunset', 'maghrib', 'asr'])
  })

  it('Dubai to San Francisco over the pole: morning follows Asr', () => {
    const p = phases(plan('DXB', 'SFO', '2027-03-21T05:00Z', 976))
    expect(p[p.indexOf('asr') + 1]).toBe('forenoon')
  })

  it('crosses the date line without a jump', () => {
    const t = Date.parse('2027-01-10T21:00Z')
    expect(phaseAt(t, 35, 179.99).phase).toBe(phaseAt(t, 35, -179.99).phase)
    expect(phases(plan('NRT', 'LAX', '2027-01-10T08:00Z', 601))).toEqual(['maghrib', 'isha', 'fajr', 'forenoon'])
  })

  it('far south: gives an estimated Fajr where the sign does not occur', () => {
    const { segments } = run(plan('JNB', 'SYD', '2026-12-26T16:00Z', 752))
    const fajr = segments.find((s) => s.phase === 'fajr')!
    expect(fajr.estimated).toBe(true)
    expect(Number.isFinite(fajr.start)).toBe(true)
  })

  it('never returns a missing time anywhere on Earth, any time of year', () => {
    for (let lat = -90; lat <= 90; lat += 3)
      for (let lon = -180; lon <= 180; lon += 45)
        for (let d = 0; d < 366; d += 11) {
          const t = timesFor(Date.UTC(2028, 0, 1) + d * 86_400_000, lat, lon)
          const order = [t.fajr, t.sunrise, t.dhuhr, t.asr, t.sunset, t.maghrib, t.isha]
          expect(order.every(Number.isFinite), `${lat},${lon} day ${d}`).toBe(true)
          for (let i = 1; i < order.length; i++) expect(order[i], `${lat},${lon} day ${d} step ${i}`).toBeGreaterThanOrEqual(order[i - 1])
        }
  })
})

describe('corrections', () => {
  const base = plan('IST', 'JFK', '2026-12-25T13:00Z', 640)

  it('passes through a position from the seat map and still lands at the destination', () => {
    const utc = base.takeoff + 300 * MIN
    const path = buildPath({ ...base, fix: { utc, source: 'seatmap', at: [62, -25] } })
    expect(distanceKm(positionAt(path, utc), [62, -25])).toBeLessThan(5)
    expect(distanceKm(path.points.at(-1)!, A.JFK)).toBeLessThan(5)
    expect(errorAt(path, utc)).toBeLessThan(30)
  })

  it('uses the remaining time as the landing time', () => {
    const utc = base.takeoff + 300 * MIN
    const path = buildPath({ ...base, fix: { utc, source: 'remaining', remaining: 390 } })
    expect((path.landing - utc) / MIN).toBe(390)
  })
})

describe('qibla', () => {
  it('matches known bearings', () => {
    expect(bearing(A.JFK, MAKKAH)).toBeCloseTo(58.5, 0)
    expect(bearing(A.IST, MAKKAH)).toBeCloseTo(151, 0)
    expect(bearing([-33.87, 151.21], MAKKAH)).toBeCloseTo(277.5, 0)
  })

  it('is behind the passenger on the way from Istanbul to New York', () => {
    const path = buildPath(plan('IST', 'JFK', '2026-12-25T13:00Z', 640))
    const t = path.start + 300 * MIN
    const q = qiblaFrom(positionAt(path, t), trackAt(path, t), errorAt(path, t), false)
    expect(Math.abs(q.relative)).toBeGreaterThan(150)
    expect(q.hidden).toBe(false)
  })

  it('is shown for most of a flight from Istanbul to Jeddah, and hidden only near the end', () => {
    const path = buildPath(plan('IST', 'JED', '2026-12-28T10:00Z', 200))
    const hidden = path.points.map((p, i) => {
      const t = path.start + i * MIN
      return qiblaFrom(p, trackAt(path, t), errorAt(path, t), false).hidden
    })
    expect(hidden.indexOf(true)).toBeGreaterThan(200 * 0.6)
    expect(hidden.some(Boolean)).toBe(true)
  })

  it('is hidden close to Makkah when the position is only estimated', () => {
    expect(qiblaFrom([22.5, 39.2], 160, 60, false).hidden).toBe(true)
    expect(qiblaFrom([22.5, 39.2], 160, 5, true).hidden).toBe(false)
  })
})
