import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { distanceKm, type LatLon } from '../src/engine/geo'
import { airport, findAirports, TURKISH } from '../src/flight/airports'
import { localToUtc } from '../src/flight/clock'

describe('airports', () => {
  it('finds a city by its English and its Turkish name', () => {
    for (const [english, turkish] of Object.entries(TURKISH)) {
      expect(findAirports(english).length, english).toBeGreaterThan(0)
      expect(findAirports(turkish).length, turkish).toBeGreaterThan(0)
    }
    const first = (q: string) => findAirports(q)[0]?.iata
    expect(['İzmir', 'Izmir', 'Adana', 'Şam', 'Üsküp', 'Atina', 'Bali', 'JFK', 'London'].map(first)).toEqual(['ADB', 'ADB', 'COV', 'DAM', 'SKP', 'ATH', 'DPS', 'JFK', 'LGW'])
  })

  it('uses the time on the ticket', () => {
    const utc = (code: string) => new Date(localToUtc('2026-12-28', '10:00', airport(code)!.tz)).toISOString().slice(11, 16)
    expect(['BAH', 'URC', 'KEP', 'IST', 'JFK', 'CJS', 'DIL'].map(utc)).toEqual(['07:00', '02:00', '04:15', '07:00', '15:00', '17:00', '01:00'])
  })
})

describe('bundled flight tracks', () => {
  const dir = new URL('../public/tracks/', import.meta.url)
  const files = readdirSync(dir).filter((f) => f !== 'index.json')

  it('lists every route file', () => {
    const { routes } = JSON.parse(readFileSync(new URL('index.json', dir), 'utf8'))
    expect([...routes].sort()).toEqual(files.map((f) => f.slice(0, 7)).sort())
  })

  it('holds only flights a plane can really make', () => {
    for (const f of files) {
      const direct = distanceKm(airport(f.slice(0, 3))!.at, airport(f.slice(4, 7))!.at)
      for (const t of JSON.parse(readFileSync(new URL(f, dir), 'utf8')).flights) {
        const name = `${f} ${t.callsign}`
        expect(t.minutes, name).toBeLessThan((direct / 800) * 60 * 1.7 + 45)
        t.points.slice(1).forEach(([share, lat, lon]: number[], i: number) => {
          const [before, a, b] = t.points[i] as [number, number, number]
          const minutes = (share - before) * t.minutes
          const km = distanceKm([a, b] as LatLon, [lat, lon])
          if (minutes >= 5) expect(km / (minutes / 60), name).toBeLessThan(1300)
          if (minutes >= 46) expect(km / (minutes / 60), `${name} stands still`).toBeGreaterThan(440)
        })
      }
    }
  })
})
