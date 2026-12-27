// Writes src/engine/data/isha16.json: where Diyanet's published Isha fits a 16 degree sun angle instead of 17.
// Inferred from about 35 published places: a country uses 16 throughout when it reaches above 45N. Japan,
// Uzbekistan, Hong Kong and Martinique were checked and use 17. Only 0 to 45N matters, because 45N and up uses published rows.
// The result is a grid. Each row lists the columns where the area starts and stops, going east from 180W.
import { readFile, writeFile } from 'node:fs/promises'
import { feature } from 'topojson-client'

const NAMES = ['United States of America', 'Canada', 'Italy', 'Bosnia and Herz.', 'Kazakhstan', 'France',
  'Russia', 'China', 'Croatia', 'Romania', 'Serbia', 'Mongolia', 'Ukraine']
const STEP = 0.1
const [ROWS, COLS] = [450, 3600]
const COAST_KM = 20

const topo = JSON.parse(await readFile(new URL('../node_modules/world-atlas/countries-10m.json', import.meta.url)))
const countries = feature(topo, topo.objects.countries).features
for (const n of NAMES) if (!countries.some((c) => c.properties.name === n)) throw new Error(`Country not found: ${n}`)

const SEA = 0, YES = 1, NO = 2
const grid = new Uint8Array(ROWS * COLS)
const col = (lon) => Math.min(COLS - 1, Math.max(0, Math.floor((lon + 180) / STEP)))
for (const c of countries) {
  const mark = NAMES.includes(c.properties.name) ? YES : NO
  const polys = c.geometry.type === 'Polygon' ? [c.geometry.coordinates] : c.geometry.coordinates
  for (const rings of polys) {
    // Diyanet lists the French overseas territories as countries of their own.
    if (c.properties.name === 'France' && !(rings[0][0][0] > -6 && rings[0][0][0] < 11)) continue
    // Islands smaller than a cell still count.
    for (const [lon, lat] of rings[0]) {
      const r = Math.floor(lat / STEP)
      if (r >= 0 && r < ROWS && grid[r * COLS + col(lon)] === SEA) grid[r * COLS + col(lon)] = mark
    }
    for (let r = 0; r < ROWS; r++) {
      const lat = (r + 0.5) * STEP
      const xs = []
      for (const ring of rings)
        for (let i = 1; i < ring.length; i++) {
          const [[x1, y1], [x2, y2]] = [ring[i - 1], ring[i]]
          if (y1 > lat !== y2 > lat) xs.push(x1 + ((lat - y1) * (x2 - x1)) / (y2 - y1))
        }
      xs.sort((a, b) => a - b)
      for (let i = 0; i + 1 < xs.length; i += 2)
        for (let x = Math.ceil((xs[i] + 180) / STEP - 0.5); x <= (xs[i + 1] + 180) / STEP - 0.5; x++) if (x >= 0 && x < COLS) grid[r * COLS + x] = mark
    }
  }
}

// Water close to the shore follows the nearest land.
const out = grid.slice()
const KM = STEP * 111.2
for (let r = 0; r < ROWS; r++) {
  const shrink = Math.cos(((r + 0.5) * STEP * Math.PI) / 180)
  const [dy, dx] = [Math.floor(COAST_KM / KM), Math.floor(COAST_KM / KM / shrink)]
  for (let x = 0; x < COLS; x++) {
    if (grid[r * COLS + x] !== SEA) continue
    let best = COAST_KM
    for (let a = -dy; a <= dy; a++)
      for (let b = -dx; b <= dx; b++) {
        const land = r + a >= 0 && r + a < ROWS ? grid[(r + a) * COLS + ((x + b + COLS) % COLS)] : SEA
        const d = Math.hypot(a, b * shrink) * KM
        if (land !== SEA && d < best) [best, out[r * COLS + x]] = [d, land]
      }
  }
}

const rows = Array.from({ length: ROWS }, (_, r) => {
  const edges = []
  for (let x = 0; x < COLS; x++) if ((out[r * COLS + x] === YES) !== (edges.length % 2 === 1)) edges.push(x)
  return edges
})
await writeFile(new URL('../src/engine/data/isha16.json', import.meta.url), JSON.stringify({ step: STEP, rows }))
console.log(`${rows.flat().length} edges in ${ROWS} rows`)

// Every airport should agree with its country.
const ISO = new Set(['US', 'CA', 'IT', 'BA', 'KZ', 'FR', 'RU', 'CN', 'HR', 'RO', 'RS', 'MN', 'UA'])
const { list } = JSON.parse(await readFile(new URL('../src/data/airports.json', import.meta.url)))
const wrong = list.filter(([, , , , iso, lat, lon]) => {
  if (lat < 0 || lat >= 45) return false
  const inside = rows[Math.floor(lat / STEP)].filter((e) => e <= Math.floor((lon + 180) / STEP)).length % 2 === 1
  return inside !== ISO.has(iso)
})
console.log(`Airports that disagree with their country: ${wrong.length}`, wrong.map((a) => `${a[0]} ${a[4]}`).join(', '))
