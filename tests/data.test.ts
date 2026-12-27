import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { distanceKm, type LatLon } from '../src/engine/geo'
import { problem, withoutSpikes } from '../scripts/track-check.mjs'
import { airport, cityName, findAirports, sureAirport, TURKISH } from '../src/flight/airports'
import { localToUtc } from '../src/flight/clock'

describe('airports', () => {
  it('finds a city by its English and its Turkish name', () => {
    for (const [english, turkish] of Object.values(TURKISH).flatMap((names) => Object.entries(names))) {
      expect(findAirports(english).length, english).toBeGreaterThan(0)
      expect(findAirports(turkish).length, turkish).toBeGreaterThan(0)
    }
    const first = (q: string) => findAirports(q)[0]?.iata
    expect(['İzmir', 'Izmir', 'Adana', 'Şam', 'Üsküp', 'Atina', 'Bali', 'JFK', 'London'].map(first)).toEqual(['ADB', 'ADB', 'COV', 'DAM', 'SKP', 'ATH', 'DPS', 'JFK', 'LGW'])
  })

  it('names the city passengers know, and in Turkish only where the country fits', () => {
    const name = (turkish: boolean) => (code: string) => cityName(airport(code)!, turkish)
    expect(['EDI', 'KRK', 'ZAG', 'TPE', 'IAD', 'ORN'].map(name(false))).toEqual(['Edinburgh', 'Krakow', 'Zagreb', 'Taipei', 'Washington', 'Oran'])
    expect(['LHR', 'YXU', 'BCN', 'BLA', 'AEX', 'JED'].map(name(true))).toEqual(['Londra', 'London', 'Barselona', 'Barcelona', 'Alexandria', 'Cidde'])
  })

  it('picks an airport from typed text only when no other one can be meant', () => {
    for (const q of ['Goa', 'Kos', 'Hue', 'Lond', 'Lar', 'Nan', 'Kiş', 'Genf', 'Bal']) expect(sureAirport(q)?.iata, q).toBeUndefined()
    expect(['Napoli', 'Naples', 'DEL', 'CAN', 'LOS', 'MAA', 'VAS', 'ERC', 'AJI', 'NOP', 'VAN', 'İST', 'ızmir'].map((q) => sureAirport(q)?.iata)).toEqual(['NAP', undefined, 'DEL', 'CAN', 'LOS', 'MAA', 'VAS', 'ERC', 'AJI', 'NOP', 'VAN', 'IST', 'ADB'])
    expect(['JFK', 'ist', 'DXB', 'esb', 'JED', 'LHR', 'SAW', 'FRA', 'AMS'].map((q) => sureAirport(q)?.iata)).toEqual(['JFK', 'IST', 'DXB', 'ESB', 'JED', 'LHR', 'SAW', 'FRA', 'AMS'])
  })

  it('uses the time on the ticket', () => {
    const utc = (code: string) => new Date(localToUtc('2026-12-28', '10:00', airport(code)!.tz)).toISOString().slice(11, 16)
    expect(['BAH', 'URC', 'KEP', 'IST', 'JFK', 'CJS', 'DIL', 'XWA', 'ULY', 'NLI', 'YBX'].map(utc)).toEqual(['07:00', '02:00', '04:15', '07:00', '15:00', '17:00', '01:00', '16:00', '06:00', '00:00', '14:00'])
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
      const [from, to] = [airport(f.slice(0, 3))!.at, airport(f.slice(4, 7))!.at]
      for (const t of JSON.parse(readFileSync(new URL(f, dir), 'utf8')).flights) {
        const name = `${f} ${t.callsign}`
        expect(problem(t), name).toBe('')
        expect(distanceKm(from, t.points[0].slice(1) as LatLon), `${name} start`).toBeLessThan(50)
        expect(distanceKm(to, t.points.at(-1).slice(1) as LatLon), `${name} end`).toBeLessThan(50)
      }
    }
  })

  it('tells a hidden stop and a false position from a real flight', () => {
    // Istanbul to Nairobi with 394 minutes out of coverage for 3,574 km, as seen on 24 December 2026.
    expect(problem({ minutes: 507, points: [[0, 41.27, 28.75], [0.2, 32, 32], [0.977, 0, 35], [1, -1.38, 36.85]] })).toBe('hidden stop')
    expect(problem({ minutes: 100, points: [[0, 41, 29], [0.1, 41, 45], [1, 41, 55]] })).toBe('false position')
    // A point about 140 km ahead of the plane, on the way to St Petersburg. The one after it is a repeat.
    const led = [[0.6, 51.7, 23.2], [0.683, 53.5, 23.5], [0.724, 54.45, 23.9], [0.805, 57.56, 28], [0.8052, 57.56, 28], [0.985, 59.89, 30.53], [1, 59.89, 30.53]]
    expect(withoutSpikes(led, 208).some(([, lat]: number[]) => lat === 57.56)).toBe(false)
    // A strong tailwind before a slow descent is real.
    const nrt = [[0.8, 38.5, 118], [0.85, 38.4, 124.5], [0.9, 38, 131], [0.95, 37, 137.3], [1, 35.77, 140.39]]
    expect(withoutSpikes(nrt, 623)).toHaveLength(5)
  })
})
