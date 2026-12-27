// Downloads Diyanet's published yearly tables and writes:
//   tests/fixtures/diyanet.json        published times, used to check our calculation
//   src/engine/data/diyanet-north.json Fajr and Isha gaps by latitude and day, 44.65N and up
// Run: node scripts/build-diyanet.mjs [--refresh]
// If Diyanet's site does not answer, the bundled tables stay as they are and the run still succeeds.
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const BASE = 'https://namazvakitleri.diyanet.gov.tr/tr-TR'
const CACHE = new URL('../.cache/diyanet/', import.meta.url)
const refresh = process.argv.includes('--refresh')

// [Diyanet id, name, lat, lon]. Ocean points are exact; cities use the city centre.
const OCEAN = [
  [32239, 45], [32343, 46], [32439, 47], [32535, 48], [32631, 49], [32727, 50],
  [32823, 51], [32919, 52], [33015, 53], [33111, 54], [33207, 55],
].map(([id, lat]) => [id, `Atlantic ${lat}N 30W`, lat, -30])

const NORTH = [
  [9083, 'Halifax', 44.65, -63.58],
  [14347, 'Kalmar', 56.663, 16.357], [14320, 'Goteborg', 57.709, 11.975],
  [14361, 'Linkoping', 58.411, 15.622], [14351, 'Stockholm', 59.329, 18.069],
  [15702, 'Oslo', 59.914, 10.752], [14339, 'Gavle', 60.675, 17.141],
  [12928, 'Tampere', 61.498, 23.761], [14383, 'Sundsvall', 62.391, 17.307],
  [15701, 'Trondheim', 63.431, 10.395], [14694, 'Reykjavik', 64.147, -21.942],
  [12919, 'Oulu', 65.012, 25.465], [12923, 'Rovaniemi', 66.503, 25.729],
  [15695, 'Bodo', 67.28, 14.405], [14400, 'Kiruna', 67.856, 20.225],
  [15700, 'Harstad', 68.799, 16.542], [15689, 'Tromso', 69.649, 18.956],
]

// Not used by the calculation, so they show how well it does somewhere new.
const CHECK = [
  [14096, 'London', 51.507, -0.128], [14124, 'Edinburgh', 55.953, -3.188],
  [14015, 'Aberdeen', 57.15, -2.094], [12929, 'Helsinki', 60.17, 24.938],
  [13976, 'Amsterdam', 52.368, 4.904], [9132, 'Montreal', 45.502, -73.567],
  [9072, 'Vancouver', 49.283, -123.121], [8584, 'Anchorage', 61.218, -149.9],
  [8903, 'New York', 40.713, -74.006], [16310, 'Jeddah', 21.543, 39.173],
  [14833, 'Tokyo', 35.69, 139.692], [12726, 'Jakarta', -6.2, 106.817],
  [13495, 'Johannesburg', -26.204, 28.047], [22182, 'Sydney', -33.869, 151.209],
  [16710, 'Dunedin', -45.874, 170.504],
  [9541, 'Istanbul', 41.005, 28.977], [32135, 'Atlantic 44N 30W', 44, -30],
  [27097, 'Atlantic 0N 0E', 0, 0],
  // Edges of the area where Isha uses 16 degrees.
  [14693, 'Palermo', 38.116, 13.361], [14001, 'Hong Kong', 22.28, 114.16],
  [16130, 'Derbent', 42.06, 48.29], [15353, 'Fort-de-France', 14.61, -61.07],
]

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık']

class NoAnswer extends Error {}
class Unreadable extends Error {}

async function page(id) {
  const file = new URL(`${id}.html`, CACHE)
  if (!refresh) {
    try { return parse(await readFile(file, 'utf8'), id) } catch {}
  }
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(`${BASE}/${id}/x-icin-namaz-vakti`, { signal: AbortSignal.timeout(45_000) })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const html = await res.text()
      const days = parse(html, id)
      await writeFile(file, html)
      return days
    } catch (e) {
      if (attempt === 3) throw e instanceof Unreadable ? e : new NoAnswer(`Diyanet ${id}: ${e.message}`)
      await new Promise((done) => setTimeout(done, attempt * 5000))
    }
  }
}

// Minutes after local midnight, or null where Diyanet prints an unusable value such as "1.00:".
const minutes = (s) => {
  const m = /^(\d{2}):(\d{2})$/.exec(s)
  return m ? +m[1] * 60 + +m[2] : null
}

function parse(html, id) {
  const table = html.slice(html.lastIndexOf('<table'))
  const days = {}
  for (const [, row] of table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    const td = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) =>
      m[1].replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).trim())
    if (td.length !== 8) continue
    const [d, month, y] = td[0].split(/\s+/)
    const mo = MONTHS.indexOf(month) + 1
    if (!mo) throw new Unreadable(`Diyanet ${id}: unknown month "${td[0]}"`)
    days[`${y}-${String(mo).padStart(2, '0')}-${d.padStart(2, '0')}`] = td.slice(2).map(minutes)
  }
  const n = Object.keys(days).length
  if (n < 365) throw new Unreadable(`Diyanet ${id}: only ${n} days found, has the page changed?`)
  return days
}

async function load(places) {
  const [out, failed] = [[], []]
  const queue = [...places]
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let p; (p = queue.shift());) {
      const [id, name, lat, lon] = p
      try {
        out.push({ id, name, lat, lon, days: await page(id) })
      } catch (e) {
        failed.push(e)
        // Diyanet's site is probably down, so leave out the rest. Downloads under way still finish.
        if (failed.length > 3) queue.length = 0
      }
    }
  }))
  return { all: out.sort((a, b) => a.lat - b.lat), failed }
}
function keepBundled(why) {
  // GitHub shows a line that starts like this on the page of the run.
  console.log(`::warning::${why}. Keeping the bundled tables.`)
  process.exit(0)
}

await mkdir(CACHE, { recursive: true })
const { all, failed } = await load([...OCEAN, ...NORTH, ...CHECK])
// Nothing readable at all means the page itself has changed, and that needs a person.
if (failed.length && !all.length && failed.every((e) => e instanceof Unreadable)) throw failed[0]
if (failed.length) keepBundled(failed[0].message)
// The latest year that every place has in full. Around New Year some pages change before others.
const daysIn = (y) => (new Date(Date.UTC(y, 1, 29)).getUTCMonth() === 1 ? 366 : 365)
const complete = (p, y) => Object.keys(p.days).filter((d) => d.startsWith(`${y}-`)).length === daysIn(y)
const years = [...new Set(all.flatMap((p) => Object.keys(p.days).map((d) => +d.slice(0, 4))))].sort()
const year = years.findLast((y) => all.every((p) => complete(p, y)))
if (!year) keepBundled(`No year is complete for every place yet (${years.join(', ')})`)
for (const p of all) p.days = Object.fromEntries(Object.entries(p.days).filter(([d]) => d.startsWith(`${year}-`)).sort(([a], [b]) => a.localeCompare(b)))
const dates = Object.keys(all[0].days)
// The engine's table has 365 days, so it leaves out 29 February.
const inYear = dates.filter((d) => !d.endsWith('-02-29'))

const gap = (from, to) => (from == null || to == null ? null : (to - from + 1440) % 1440)
const used = new Set([...OCEAN, ...NORTH].map(([id]) => id))
const rows = all.filter((p) => used.has(p.id)).map((p) => ({
  lat: p.lat,
  name: p.name,
  fajr: inYear.map((d) => gap(p.days[d][0], p.days[d][1])),
  isha: inYear.map((d) => gap(p.days[d][4], p.days[d][5])),
}))

await writeFile(new URL('../tests/fixtures/diyanet.json', import.meta.url),
  JSON.stringify({ source: BASE, used: [...used], columns: ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'], places: all }))
await writeFile(new URL('../src/engine/data/diyanet-north.json', import.meta.url),
  JSON.stringify({ source: `Diyanet İşleri Başkanlığı, ${BASE}`, year, rows }))

console.log(`${all.length} places, ${dates[0]} to ${dates.at(-1)}`)
for (const r of rows) {
  const at = (a, md) => a[inYear.indexOf(`${year}-${md}`)]
  const bad = [...r.fajr, ...r.isha].filter((x) => x == null).length
  console.log(`${r.lat.toFixed(1).padStart(5)} ${r.name.padEnd(18)} fajr/isha gap  Dec ${at(r.fajr, '12-21')}/${at(r.isha, '12-21')}  Mar ${at(r.fajr, '03-21')}/${at(r.isha, '03-21')}  Jun ${at(r.fajr, '06-21')}/${at(r.isha, '06-21')}  missing ${bad}`)
}
