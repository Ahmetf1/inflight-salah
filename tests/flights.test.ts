import { describe, expect, it } from 'vitest'
import { bearing, between, distanceKm, MAKKAH, move, type LatLon } from '../src/engine/geo'
import { buildPath, directRoute, errorAt, flightPath, guessMinutes, positionAt, trackAt, variant, type Fix, type Leg, type Plan } from '../src/engine/path'
import { qiblaFrom } from '../src/engine/qibla'
import { MIN } from '../src/engine/sun'
import { prayersOf, segmentAt, timeline } from '../src/engine/timeline'
import { phaseAt, timesFor } from '../src/engine/times'

const A = {
  IST: [41.2753, 28.7519], JFK: [40.6413, -73.7781], LAX: [33.9416, -118.4085], SFO: [37.6213, -122.379],
  LHR: [51.47, -0.4543], DXB: [25.2532, 55.3657], NRT: [35.772, 140.3929], JNB: [-26.1367, 28.241],
  SYD: [-33.9399, 151.1753], JED: [21.6796, 39.1565], HND: [35.5523, 139.78], ICN: [37.4691, 126.4505],
  DEL: [28.5562, 77.1], SEA: [47.449, -122.309], SGN: [10.8188, 106.652], SCL: [-33.393, -70.7858], MEL: [-37.6733, 144.8433], HEL: [60.3172, 24.9633],
  HKG: [22.3089, 113.9146], GRU: [-23.4356, -46.4731], SIN: [1.3592, 103.9894], EWR: [40.6925, -74.1687],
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

  /** Follows a flight over other places than expected, with a position every half hour. Gives [phase, day, nth] at each. */
  const follow = (p: Plan, via: LatLon[]) => {
    const stops = [p.from, ...via, p.to]
    const legs = stops.slice(1).map((b, i) => distanceKm(stops[i], b))
    const minutes = Math.round(legs.reduce((a, b) => a + b) / 14.6)
    const real = (m: number): LatLon => {
      let [i, d] = [0, m * 14.6]
      while (i < legs.length - 1 && d > legs[i]) d -= legs[i++]
      return between(stops[i], stops[i + 1], Math.min(1, d / legs[i]))
    }
    const trail: Fix[] = []
    const shown: { now: ReturnType<typeof segmentAt> & {}; at: LatLon; minute: number }[] = []
    for (let m = 30; m < minutes - 20; m += 30) {
      const seen: Fix = { utc: p.takeoff + m * MIN, source: 'gps', at: real(m) }
      const path = buildPath({ ...p, confirmed: true, fix: seen, trail: [...trail] })
      for (const x of trail) expect(distanceKm(positionAt(path, x.utc), x.at!)).toBeLessThan(20)
      shown.push({ now: segmentAt(timeline(path), seen.utc)!, at: real(m), minute: m })
      trail.push(seen)
    }
    return shown
  }

  it('Singapore to Newark over the Pacific: the next day stays the next day at every correction', () => {
    for (const day of ['2027-04-10T04:00Z', '2027-01-15T16:00Z', '2027-07-20T10:00Z']) {
      const p = plan('SIN', 'EWR', day, guessMinutes(A.SIN, A.EWR))
      const shown = follow(p, [[35, 140], [55, 170], [60, -150]])
      shown.forEach(({ now, at, minute }, i) => {
        // Going east, the day at the place below only moves on, and the date line adds one.
        const solar = timesFor(p.takeoff + minute * MIN, ...at)
        expect(now.day, `${day} ${minute}`).toBeGreaterThanOrEqual(shown[Math.max(0, i - 1)].now.day)
        if (at[1] < 0 && now.phase === 'dhuhr') expect([now.nth, now.day], `${day} ${minute}`).toEqual([0, Math.floor((solar.dhuhr + at[1] * 4 * MIN) / 86_400_000) + 1])
      })
    }
  })

  it('Dubai to San Francisco over Siberia: the evening after a new Asr is new as well', () => {
    for (let d = 0; d < 365; d += 70) {
      const p = plan('DXB', 'SFO', new Date(Date.UTC(2027, 0, 1 + d, 4, 30)).toISOString(), guessMinutes(A.DXB, A.SFO))
      const shown = follow(p, [[60, 62], [77, 100], [72, -165]])
      shown.forEach(({ now, minute }, i) => {
        if (i) expect(now.day, `day ${d} ${minute}`).toBeGreaterThanOrEqual(shown[i - 1].now.day)
        if (now.phase !== 'forenoon' && now.phase !== 'sunset') expect(now.nth, `day ${d} ${minute} ${now.phase}`).toBe(0)
      })
    }
  })

  it('where the plane may pass the pole on either side, a prayer after it counts as new', () => {
    const { segments } = run(plan('SIN', 'EWR', '2027-04-10T04:00Z', guessMinutes(A.SIN, A.EWR)))
    const dhuhr = segments.filter((s) => s.phase === 'dhuhr')
    expect(dhuhr.map((s) => [s.nth, s.day - dhuhr[0].day])).toEqual([[0, 0], [0, 1]])
    // A new day may begin in the afternoon there. Its Dhuhr is then named with Asr.
    const evening = run(plan('DXB', 'SFO', '2027-04-22T15:39Z', guessMinutes(A.DXB, A.SFO))).segments.find((s) => s.phase === 'asr')!
    expect([evening.nth, evening.both]).toEqual([0, true])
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

  it('says a time may not have begun yet only as long as a path beside the expected one has not reached it', () => {
    let [began, ended] = [0, 0]
    for (const [a, b, minutes] of [['IST', 'JFK', 640], ['LHR', 'SFO', 660], ['JFK', 'IST', 570]] as const)
      for (let d = 0; d < 365; d += 40)
        for (const h of [5, 13, 21]) {
          const p = { ...plan(a, b, new Date(Date.UTC(2027, 0, 1 + d, h)).toISOString(), minutes), confirmed: true }
          for (const s of run(p).segments) {
            if (s.late !== null) began++
            if (s.still !== null) ended++
            if (s.late !== null) expect(s.late, `${a}-${b} ${d} ${h} ${s.phase}`).toBeGreaterThan(s.start)
            if (s.still !== null) expect([s.phase === 'sunset' || s.phase === 'forenoon', s.still > s.start]).toEqual([true, true])
            // The list and the card name the same latest moment.
            if (s.late !== null && Number.isFinite(s.late)) expect(s.late - s.startRange[1], `${a}-${b} ${d} ${h} ${s.phase}`).toBeLessThan(10 * MIN)
          }
          // With a position from just now there is nothing to doubt for longer than a few minutes.
          const utc = p.takeoff + 400 * MIN
          const now = segmentAt(run({ ...p, fix: { utc, source: 'gps', at: positionAt(buildPath(p), utc) } }).segments, utc)!
          if (now.start < utc - 60 * MIN) expect((now.late ?? 0) - utc, `${a}-${b} ${d} ${h} ${now.phase}`).toBeLessThan(15 * MIN)
        }
    expect([began > 20, ended > 10]).toEqual([true, true])
  })

  it('in the morning, does not rule out Fajr while it is in on a path beside the expected one', () => {
    for (const [from, to, takeoff, minutes] of [[A.IST, [29.98, -95.34], '2027-11-21T04:10Z', 817], [A.SEA, A.IST, '2027-09-05T03:10Z', guessMinutes(A.SEA, A.IST)]] as [LatLon, LatLon, string, number][]) {
      const path = buildPath({ from, to, takeoff: Date.parse(takeoff), confirmed: true, minutes, route: directRoute(from, to) })
      const segments = timeline(path)
      const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => timeline({ ...variant(path, x, y), errorKm: 0, slip: 0 }))
      const morning = segments.findIndex((s, i) => s.phase === 'forenoon' && segments[i - 1]?.phase === 'fajr')
      const ends = beside.flat().filter((s) => s.phase === 'fajr' && s.day === segments[morning - 1].day).map((s) => s.end)
      expect(Math.max(...ends) - segments[morning].start).toBeGreaterThan(30 * MIN)
      expect(Math.abs(segments[morning].still! - Math.max(...ends)) / MIN).toBeLessThan(5)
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

  it('keeps to the way the plane has come, without a position it cannot have come from', () => {
    const seen = (m: number, at: LatLon): Fix & { at: LatLon } => ({ utc: base.takeoff + m * MIN, source: 'seatmap', at })
    const trail = [seen(100, [50, 15]), seen(200, [58, -5]), seen(290, [58, 28])]
    const path = buildPath({ ...base, trail, fix: seen(300, [62, -25]) })
    for (const p of trail.slice(0, 2)) expect(distanceKm(positionAt(path, p.utc), p.at)).toBeLessThan(5)
    // East was entered instead of West.
    expect(distanceKm(positionAt(path, trail[2].utc), trail[2].at)).toBeGreaterThan(1000)
    // The time left says nothing about the place, so the last position still counts.
    const later = buildPath({ ...base, trail: trail.slice(0, 2), fix: { utc: base.takeoff + 230 * MIN, source: 'remaining', remaining: 410 } })
    expect(distanceKm(positionAt(later, trail[1].utc), trail[1].at)).toBeLessThan(5)
    expect(errorAt(later, trail[1].utc)).toBeLessThan(30)
    expect((later.landing - base.takeoff) / MIN).toBe(640)
    for (const x of [path, later]) x.points.slice(1).forEach((p, i) => expect(distanceKm(p, x.points[i])).toBeLessThan(25))
  })

  it('a mistyped position does not count once it is corrected', () => {
    const p = { ...base, confirmed: true }
    const plain = buildPath(p)
    const right = (m: number) => positionAt(plain, p.takeoff + m * MIN)
    const typed = (m: number, at: LatLon): Fix => ({ utc: p.takeoff + m * MIN, source: 'seatmap', at })
    const left = (m: number): Fix => ({ utc: p.takeoff + m * MIN, source: 'remaining', remaining: 640 - m })
    const [lat, lon] = right(240)
    for (const wrong of [[lat, -lon], [lat - 5, lon], [lat, lon + 10], [lat, lon - 10]] as LatLon[]) {
      const slip = typed(240, wrong)
      for (const [name, x] of Object.entries({
        'right two minutes later': buildPath({ ...p, trail: [slip], fix: typed(242, right(242)) }),
        'then two more': buildPath({ ...p, trail: [slip, typed(242, right(242)), typed(300, right(300))], fix: typed(400, right(400)) }),
        'then the time left': buildPath({ ...p, trail: [slip, typed(242, right(242))], fix: left(300) }),
      }))
        for (const m of [60, 200, 240, 300, 500]) expect(distanceKm(positionAt(x, p.takeoff + m * MIN), right(m)), `${wrong} ${name} ${m}`).toBeLessThan(150)
    }
    // East instead of West, and then only the time left: the plane could never get there in time.
    const later = right(330)
    const x = buildPath({ ...p, trail: [typed(330, [later[0], -later[1]])], fix: left(333) })
    expect([x.start, x.known]).toEqual([p.takeoff, []])
  })

  it('a right position counts, also when a time was entered wrong or in the same minute', () => {
    const plain = buildPath({ ...base, confirmed: true })
    const after = (m: number, seconds = 0) => base.takeoff + m * MIN + seconds * 1000
    const seen = (m: number, seconds = 0): Fix => ({ utc: after(m, seconds), source: 'seatmap', at: positionAt(plain, after(m, seconds)) })
    const left = (m: number, seconds = 0): Fix => ({ utc: after(m, seconds), source: 'remaining', remaining: 640 - m })
    const p = { ...base, confirmed: true }
    for (const [name, x] of Object.entries({
      'take-off 30 minutes late': buildPath({ ...p, takeoff: after(30), trail: [seen(120)], fix: left(125) }),
      'take-off 45 minutes late': buildPath({ ...p, takeoff: after(45), trail: [seen(90)], fix: left(95) }),
      'take-off 60 minutes late': buildPath({ ...p, takeoff: after(60), trail: [seen(120)], fix: left(125) }),
      'arrival 3 hours late': buildPath({ ...p, minutes: 820, trail: [seen(320)], fix: left(325) }),
      'same half minute': buildPath({ ...p, trail: [seen(120, 5)], fix: left(120, 20) }),
      'over the half minute': buildPath({ ...p, trail: [seen(120, 20)], fix: left(120, 45) }),
    })) {
      expect(x.known.length, name).toBeGreaterThan(0)
      const now = x.known.at(-1)! * MIN + x.start
      expect(distanceKm(positionAt(x, now), positionAt(plain, now)), name).toBeLessThan(40)
      expect(Math.abs(x.landing - plain.landing) / MIN, name).toBeLessThanOrEqual(2)
      expect(Math.max(...x.points.slice(1).map((q, i) => distanceKm(q, x.points[i]))), name).toBeLessThan(26)
    }
  })

  it('goes straight between two positions, also where the route bends there', () => {
    const p = plan('SIN', 'EWR', '2027-04-10T04:00Z', guessMinutes(A.SIN, A.EWR))
    const typed = (m: number, at: LatLon): Fix => ({ utc: p.takeoff + m * MIN, source: 'seatmap', at })
    const path = buildPath({ ...p, confirmed: true, trail: [typed(600, [58, -170]), typed(640, [60, -160])], fix: typed(660, [60, -155]) })
    for (let i = 601; i <= 660; i++) expect(distanceKm(path.points[i], path.points[i - 1])).toBeLessThan(25)
    expect(Math.abs(trackAt(path, p.takeoff + 655 * MIN) - 90)).toBeLessThan(25)
  })

  it('a position from GPS is just as exact in the second half of a minute', () => {
    const p = { ...plan('JED', 'JFK', '2026-12-28T10:00Z', 760), confirmed: true }
    for (let s = 8 * 60; s < 12 * 60; s += 7) {
      const utc = p.takeoff + s * 1000
      expect(errorAt(buildPath({ ...p, fix: { utc, source: 'gps', at: positionAt(buildPath(p), utc) } }), utc), `${s} s`).toBeLessThan(35)
    }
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
    // The time left to New York says nothing about the length of the way home.
    const home = turnBack(turn)
    const timed = flightPath(A.IST, base.takeoff, true, { ...home, turn: { utc: turn, before: { ...home.turn!.before, fix: { utc: turn - 30 * MIN, source: 'remaining', remaining: 430 } } } })
    expect(errorAt(timed, timed.landing)).toBeGreaterThan(150)
    for (let t = path.start; t < path.landing; t += MIN) expect(Math.abs(errorAt(path, t + MIN) - errorAt(path, t))).toBeLessThan(25)
  })

  it('a plane that is already in the air took off earlier than planned', () => {
    const utc = base.takeoff - 10 * MIN
    const path = buildPath({ ...base, fix: { utc, source: 'gps', at: [42.3, 26.8], track: 300 } })
    expect(path.start).toBeLessThan(utc)
    expect((utc - path.start) / MIN).toBeLessThan(30)
    expect(distanceKm(positionAt(path, utc), [42.3, 26.8])).toBeLessThan(5)
    // Before that, the phone is on another flight: far away, or about to land at the airport.
    for (const [minutes, at] of [[300, [30, 40]], [66, [41.1, 29.1]], [40, [41.1, 29.1]]] as [number, LatLon][]) {
      const other = buildPath({ ...base, fix: { utc: base.takeoff - minutes * MIN, source: 'gps', at } })
      expect([other.start, other.corrected]).toEqual([base.takeoff, false])
    }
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
