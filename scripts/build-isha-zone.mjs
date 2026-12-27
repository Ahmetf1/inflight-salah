// Writes src/engine/data/isha16.json: outlines of countries where Diyanet's published Isha
// fits a 16 degree sun angle instead of 17. Inferred from about 35 published places: a country
// uses 16 throughout when it reaches above 45N. Japan and Uzbekistan were checked and use 17.
// Only countries with land between 0 and 45N matter, because 45N and up uses published rows.
import { readFile, writeFile } from 'node:fs/promises'
import { feature } from 'topojson-client'

const NAMES = ['United States of America', 'Canada', 'Italy', 'Bosnia and Herz.', 'Kazakhstan', 'France',
  'Russia', 'China', 'Croatia', 'Romania', 'Serbia', 'Mongolia', 'Ukraine']

const topo = JSON.parse(await readFile(new URL('../node_modules/world-atlas/countries-110m.json', import.meta.url)))
const all = feature(topo, topo.objects.countries).features
const rings = []
for (const name of NAMES) {
  const f = all.find((x) => x.properties.name === name)
  if (!f) throw new Error(`Country not found: ${name}`)
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
  for (const [outer] of polys) {
    const lats = outer.map((p) => p[1])
    if (Math.min(...lats) >= 45 || Math.max(...lats) < 0) continue
    rings.push(outer.map(([x, y]) => [+x.toFixed(2), +y.toFixed(2)]))
  }
}
await writeFile(new URL('../src/engine/data/isha16.json', import.meta.url), JSON.stringify(rings))
console.log(`${rings.length} outlines, ${rings.flat().length} points`)
