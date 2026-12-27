import { describe, expect, it } from 'vitest'
import { bearing, distanceKm, MAKKAH, move, type LatLon } from '../src/engine/geo'
import { buildPath, directRoute, errorAt, flightPath, guessMinutes, positionAt, trackAt, type Leg, type Plan } from '../src/engine/path'
import { qiblaFrom } from '../src/engine/qibla'
import { MIN } from '../src/engine/sun'
import { prayersOf, timeline } from '../src/engine/timeline'
import { phaseAt, timesFor } from '../src/engine/times'

const A = {
  IST: [41.2753, 28.7519], JFK: [40.6413, -73.7781], LAX: [33.9416, -118.4085], SFO: [37.6213, -122.379],
  LHR: [51.47, -0.4543], DXB: [25.2532, 55.3657], NRT: [35.772, 140.3929], JNB: [-26.1367, 28.241],
  SYD: [-33.9399, 151.1753], JED: [21.6796, 39.1565], HND: [35.5523, 139.78], ICN: [37.4691, 126.4505],
  DEL: [28.5562, 77.1], SEA: [47.449, -122.309], SGN: [10.8188, 106.652], SCL: [-33.393, -70.7858], MEL: [-37.6733, 144.8433], HEL: [60.3172, 24.9633],
  HKG: [22.3089, 113.9146], GRU: [-23.4356, -46.4731],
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

  it('flying east, the next day\'s prayers are new ones, also across the date line', () => {
    for (const p of [plan('IST', 'HND', '2026-12-28T00:00Z', 640), plan('DXB', 'SYD', '2026-12-27T22:33Z', 835), plan('ICN', 'JFK', '2026-12-28T01:00Z', 800), plan('HND', 'JFK', '2026-12-28T09:00Z', 760)]) {
      const { segments } = run(p)
      expect(segments.filter((s) => s.nth > 0 && s.phase !== 'forenoon')).toEqual([])
      const isha = segments.filter((s) => s.phase === 'isha')
      expect(new Set(isha.map((s) => s.day)).size).toBe(isha.length)
    }
  })

  it('flying west, a prayer that comes back is the same prayer', () => {
    const asr = run(plan('LHR', 'SFO', '2026-12-27T14:00Z', 660)).segments.filter((s) => s.phase === 'asr')
    expect(asr.map((s) => s.nth)).toEqual([0, 1])
    expect(asr[0].day).toBe(asr[1].day)
    expect(asr[1].startRange[0]).toBeGreaterThan(asr[0].end)
  })

  it('where the sun does not rise, Dhuhr is not left out', () => {
    const both = run(plan('DEL', 'SFO', '2026-12-28T22:00Z', 930)).segments.find((s) => s.both)!
    expect(both.phase).toBe('asr')
    expect(prayersOf(both)).toEqual(['dhuhr', 'asr'])
    // Dhuhr has already come in further south, so only Asr returns.
    const back = run(plan('IST', 'SFO', '2026-12-28T10:00Z', 859)).segments.filter((s) => s.phase === 'asr')
    expect(back.map((s) => [s.nth, s.both])).toEqual([[0, false], [1, false]])
  })

  it('near the pole in summer, Asr does not begin at midday and is not skipped', () => {
    for (const lat of [80, 85, 86, 88]) {
      const t = timesFor(Date.parse('2027-06-21T12:00Z'), lat, 0)
      expect((t.asr - t.dhuhr) / MIN, `${lat}N`).toBeGreaterThan(300)
      expect((t.sunset - t.asr) / MIN, `${lat}N`).toBeGreaterThanOrEqual(60)
    }
  })

  it('Johannesburg to Sydney: the far-south estimate does not undo Fajr', () => {
    const p = phases(plan('JNB', 'SYD', '2026-12-20T15:00Z', 752))
    expect(p.filter((x) => x === 'fajr')).toHaveLength(1)
  })

  it('Santiago to Melbourne: the far-south estimate does not hide a sunrise', () => {
    const { path, segments } = run(plan('SCL', 'MEL', '2027-01-11T05:00Z', guessMinutes(A.SCL, A.MEL)))
    const shown = segments.find((s) => path.start + 450 * MIN >= s.start && path.start + 450 * MIN < s.end)!
    expect(shown.phase).toBe('forenoon')
    expect(segments.filter((s) => s.phase === 'fajr').map((s) => s.nth)).toEqual([0, 1])
  })

  it('in the far south, differs from the times at the ground only for a while after a switch to the estimate', () => {
    for (const [a, b, minutes] of [['SCL', 'MEL', 840], ['MEL', 'SCL', 740], ['SYD', 'JNB', 850], ['JNB', 'SYD', 700]] as const)
      for (let d = 0; d < 365; d += 13) {
        const { path, segments } = run(plan(a, b, new Date(Date.UTC(2027, 0, 1 + d, (d * 7) % 24)).toISOString(), minutes))
        for (const s of segments) {
          let wrong = 0
          for (let t = s.start; t < s.end; t += MIN) {
            const real = phaseAt(t, ...positionAt(path, t)).phase
            if (real !== s.phase) wrong++
            const night = ['maghrib', 'isha', 'fajr']
            // Maghrib also stays in when the sun is only just back above the horizon.
            const kept = night.includes(s.phase) && (night.includes(real) || (s.phase === 'maghrib' && real === 'sunset'))
            if (wrong > 10) expect(kept, `${a}-${b} day ${d}: ${s.phase} shown, ${real} below`).toBe(true)
          }
          expect(wrong, `${a}-${b} day ${d} ${s.phase}`).toBeLessThanOrEqual(200)
        }
      }
  })

  it('names Dhuhr even where it gives way to Asr within a minute', () => {
    const { segments } = run(plan('HND', 'JFK', '2027-01-21T16:00Z', guessMinutes(A.HND, A.JFK)))
    expect(segments.flatMap(prayersOf)).toContain('dhuhr')
  })

  it('a prayer from before take-off is not a new one when it comes back', () => {
    const fajr = run(plan('IST', 'LAX', '2027-12-17T05:47Z', 800)).segments.find((s) => s.phase === 'fajr')!
    expect(fajr.nth).toBe(1)
    const asr = run(plan('HEL', 'LAX', '2026-12-28T13:45Z', guessMinutes(A.HEL, A.LAX))).segments.find((s) => s.phase === 'asr')!
    expect([asr.nth, asr.both]).toEqual([1, false])
  })

  it('passing the pole on the other side does not turn the next evening into the same one', () => {
    const p = plan('SFO', 'DXB', '2026-12-28T23:50Z', guessMinutes(A.SFO, A.DXB))
    const utc = p.takeoff + 300 * MIN
    const [here, track] = [positionAt(buildPath(p), utc), trackAt(buildPath(p), utc)]
    const last = [0, 100, 200, 240, 260, 300, 400].map((km) => {
      const { segments } = run({ ...p, fix: { utc, source: 'seatmap', at: move(here, track - 90, km) } })
      const maghrib = segments.filter((s) => s.phase === 'maghrib')
      return [maghrib.at(-1)!.day - maghrib[0].day, maghrib.at(-1)!.nth]
    })
    expect(new Set(last.map(String))).toEqual(new Set(['1,0']))
    const { segments } = run(plan('HKG', 'JFK', '2026-12-28T08:50Z', guessMinutes(A.HKG, A.JFK)))
    expect(segments.at(-1)!.phase === 'isha' && segments.at(-1)!.uncertain).toBe(false)
  })

  it('Maghrib can begin as early as the sunset before it', () => {
    for (const p of [plan('IST', 'JFK', '2026-12-28T12:00Z', 640), plan('JFK', 'IST', '2026-12-28T10:00Z', 570), plan('LHR', 'JFK', '2026-12-28T15:00Z', 470)]) {
      const { segments } = run(p)
      segments.forEach((s, i) => {
        if (s.phase !== 'maghrib' || segments[i - 1]?.phase !== 'sunset') return
        const late = (s.startRange[0] - segments[i - 1].startRange[0]) / MIN
        expect(late).toBeGreaterThanOrEqual(0)
        // Flying west, the seven minutes between the two last longer.
        expect(late).toBeLessThan(25)
      })
    }
  })

  it('when a prayer comes twice, the first is not said to begin with the second', () => {
    for (let d = 0; d < 365; d += 10)
      for (const h of [9, 11, 13]) {
        const { segments } = run(plan('IST', 'JFK', new Date(Date.UTC(2027, 0, 1 + d, h)).toISOString(), 640))
        segments.forEach((s, i) => {
          const again = segments.slice(i + 1).find((x) => x.phase === s.phase && x.day === s.day)
          if (again) expect(s.startRange[1], `day ${d} ${h}h ${s.phase}`).toBeLessThan(again.start)
        })
      }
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

  it('the remaining time does not move the plane back or make its position exact', () => {
    const long = { ...plan('IST', 'SGN', '2026-12-28T12:27Z', 568), confirmed: true }
    const utc = long.takeoff + 92 * MIN
    const [before, after] = [buildPath(long), buildPath({ ...long, fix: { utc, source: 'remaining', remaining: 521 } })]
    expect(distanceKm(positionAt(before, utc), positionAt(after, utc))).toBeLessThan(150)
    expect(errorAt(after, utc)).toBeGreaterThan(100)
  })

  it('a position far from the airport is never one minute from landing', () => {
    const utc = base.takeoff + 610 * MIN
    const path = buildPath({ ...base, fix: { utc, source: 'seatmap', at: [41.98, -74.06] } })
    expect((path.landing - utc) / MIN).toBeGreaterThan(12)
  })

  it('after turning back, a position on the way out is read as the way home', () => {
    const utc = base.takeoff + 240 * MIN
    const home = turnBack(base.takeoff + 180 * MIN)
    const planned = flightPath(A.IST, base.takeoff, true, home)
    const path = flightPath(A.IST, base.takeoff, true, { ...home, fix: { utc, source: 'seatmap', at: positionAt(planned, utc) } })
    expect(Math.abs((path.landing - planned.landing) / MIN)).toBeLessThan(10)
    expect(Math.abs(bearing(positionAt(path, utc), A.IST) - trackAt(path, utc))).toBeLessThan(30)
  })

  const turnBack = (utc: number): Leg => ({ to: A.IST, minutes: 0, route: { kind: 'direct', points: [] }, turn: { utc, before: { to: base.to, minutes: base.minutes, route: base.route } } })

  it('after a turn, a corrected take-off time moves the turn to another place, not to another moment', () => {
    const turn = base.takeoff + 240 * MIN
    const [first, later] = [0, 60].map((late) => flightPath(A.IST, base.takeoff + late * MIN, true, turnBack(turn)))
    const heading = (path: typeof first, minutes: number) => {
      const t = turn + minutes * MIN
      return Math.abs(((trackAt(path, t) - bearing(positionAt(path, t), A.IST) + 540) % 360) - 180)
    }
    for (const path of [first, later]) {
      expect(heading(path, -20)).toBeGreaterThan(140)
      for (const after of [10, 30, 60]) expect(heading(path, after)).toBeLessThan(20)
    }
    // An hour less on the way out is about an hour less on the way home.
    expect((first.landing - later.landing) / MIN).toBeGreaterThan(40)
    expect((first.landing - later.landing) / MIN).toBeLessThan(80)
  })

  it('a change of destination does not make the position any better known', () => {
    const turn = base.takeoff + 240 * MIN
    const before = errorAt(buildPath(base), turn)
    const path = flightPath(A.IST, base.takeoff, true, turnBack(turn))
    expect(errorAt(path, turn)).toBeGreaterThan(before * 0.9)
    expect(errorAt(path, turn + 60 * MIN)).toBeGreaterThan(before * 0.6)
    for (let t = path.start; t < path.landing; t += MIN) expect(Math.abs(errorAt(path, t + MIN) - errorAt(path, t))).toBeLessThan(25)
  })

  it('a plane that is already in the air took off earlier than planned', () => {
    const utc = base.takeoff - 10 * MIN
    const path = buildPath({ ...base, fix: { utc, source: 'gps', at: [42.3, 26.8], track: 300 } })
    expect(path.start).toBeLessThan(utc)
    expect((utc - path.start) / MIN).toBeLessThan(30)
    expect(distanceKm(positionAt(path, utc), [42.3, 26.8])).toBeLessThan(5)
    // Hours before take-off, the phone is on another flight.
    const other = buildPath({ ...base, fix: { utc: base.takeoff - 300 * MIN, source: 'gps', at: [30, 40] } })
    expect([other.start, other.corrected]).toEqual([base.takeoff, false])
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

  it('counts the position error everywhere, without a step', () => {
    const path = buildPath(plan('GRU', 'DXB', '2027-01-10T04:00Z', 900))
    const spread = path.points.map((p, i) => qiblaFrom(p, 0, errorAt(path, path.start + i * MIN), false).spread)
    spread.slice(1).forEach((s, i) => { if (s < 60) expect(Math.abs(s - spread[i]), `minute ${i}`).toBeLessThanOrEqual(3) })
    // Close to the point opposite Makkah every direction changes quickly too.
    expect(qiblaFrom([-21.3, -140.1], 100, 139, false).hidden).toBe(true)
    expect(qiblaFrom([-21.3, -120], 100, 139, false).hidden).toBe(false)
  })

  it('is hidden close to Makkah when the position is only estimated', () => {
    expect(qiblaFrom([22.5, 39.2], 160, 60, false).hidden).toBe(true)
    expect(qiblaFrom([22.5, 39.2], 160, 5, true).hidden).toBe(false)
  })
})
