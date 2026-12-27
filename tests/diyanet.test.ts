import { describe, expect, it } from 'vitest'
import fixture from './fixtures/diyanet.json'
import { timesFor } from '../src/engine/times'

type Place = { id: number; name: string; lat: number; lon: number; days: Record<string, (number | null)[]> }
const KEYS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'] as const
const used = new Set(fixture.used)

/** Difference from Diyanet in minutes for each prayer, on every day of the table. */
function compare(p: Place) {
  const err = KEYS.map(() => [] as number[])
  for (const [date, printed] of Object.entries(p.days)) {
    const day = Date.parse(date)
    const t = timesFor(day + 720 * 60_000 - p.lon * 240_000, p.lat, p.lon)
    // The clock offset is not printed, so take it from Dhuhr, to the nearest quarter hour.
    const zone = Math.round((printed[2]! - (t.dhuhr - day) / 60_000) / 15) * 15
    KEYS.forEach((k, i) => {
      if (printed[i] == null) return
      const e = (t[k] - day) / 60_000 + zone - printed[i]!
      err[i].push(Math.abs(((((e + 720) % 1440) + 1440) % 1440) - 720))
    })
  }
  return err.map((e) => ({ mean: e.reduce((a, b) => a + b, 0) / e.length, worst: Math.max(...e), days: e.length }))
}

describe('matches Diyanet on every day of its yearly tables', () => {
  for (const p of fixture.places as unknown as Place[]) {
    const seen = used.has(p.id)
    // These margins are the ones stated in the site. Below 45N and in the south it is a plain calculation.
    const [mean, worst] = p.lat < 45 ? [0.5, 1] : [2, 7]
    it(`${p.name} (${p.lat})${seen ? '' : ', not used by the engine'}`, () => {
      compare(p).forEach((r, i) => {
        expect(r.days, `${KEYS[i]} days`).toBeGreaterThanOrEqual(300)
        expect(r.mean, `${KEYS[i]} average`).toBeLessThan(mean)
        expect(r.worst, `${KEYS[i]} worst day`).toBeLessThan(worst)
      })
    })
  }
})
