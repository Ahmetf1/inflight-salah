// Writes src/data/airports.json (OurAirports, public domain) and src/data/airlines.json
// (Virtual Radar Server standing data, CC0).
import { writeFile } from 'node:fs/promises'
import tzlookup from 'tz-lookup'

const AIRPORTS = 'https://davidmegginson.github.io/ourairports-data/airports.csv'
const AIRLINES = 'https://raw.githubusercontent.com/vradarserver/standing-data/main/airlines/schema-01/airlines.csv'

function csv(text) {
  const rows = []
  let row = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  const head = rows.shift().map((h) => h.replace(/^\uFEFF/, ''))
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])))
}
const get = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) })
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return csv(await res.text())
}

const [airports, airlines] = await Promise.all([get(AIRPORTS), get(AIRLINES)])

// Airports the source lists under a suburb, by the city passengers know.
const CITY = { SAW: 'Istanbul', MXP: 'Milan', BRU: 'Brussels', NRT: 'Tokyo', CGN: 'Cologne', BGY: 'Milan', STN: 'London', LTN: 'London', ORY: 'Paris', BVA: 'Paris', EWR: 'Newark, New York', ZRH: 'Zurich', KIX: 'Osaka', CRL: 'Brussels', HHN: 'Frankfurt' }

const zones = []
const zone = (tz) => (zones.includes(tz) ? zones.indexOf(tz) : zones.push(tz) - 1)
const SIZE = { large_airport: 0, medium_airport: 1 }
const list = airports
  .filter((a) => /^[A-Z]{3}$/.test(a.iata_code) && a.scheduled_service === 'yes')
  .sort((a, b) => (SIZE[a.type] ?? 2) - (SIZE[b.type] ?? 2) || a.iata_code.localeCompare(b.iata_code))
  .map((a) => {
    const [lat, lon] = [+(+a.latitude_deg).toFixed(3), +(+a.longitude_deg).toFixed(3)]
    return [a.iata_code, a.icao_code || a.ident, CITY[a.iata_code] ?? a.municipality, a.name.replace(/ (International )?Airport$/i, ''), a.iso_country, lat, lon, zone(tzlookup(lat, lon))]
  })
if (list.length < 3500) throw new Error(`Only ${list.length} airports, has the source changed?`)
await writeFile(new URL('../src/data/airports.json', import.meta.url), JSON.stringify({ zones, list }))

const codes = {}
for (const a of airlines)
  if (/^[A-Z0-9]{2}$/.test(a.IATA) && /^[A-Z]{3}$/.test(a.ICAO)) (codes[a.IATA] ??= []).push(a.ICAO)
if (!codes.TK?.includes('THY')) throw new Error('Turkish Airlines is missing from the airline list')
await writeFile(new URL('../src/data/airlines.json', import.meta.url), JSON.stringify(codes))
console.log(`${list.length} airports, ${zones.length} time zones, ${Object.keys(codes).length} airline codes`)
