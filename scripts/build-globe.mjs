// Writes public/globe/day.webp and night.webp (NASA) and src/globe/borders.json (Natural Earth, public domain).
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import sharp from 'sharp'
import { mesh } from 'topojson-client'

const BASE = 'https://assets.science.nasa.gov/content/dam/science/esd/eo/images'
const out = new URL('../public/globe/', import.meta.url)
await mkdir(out, { recursive: true })
await mkdir(new URL('../src/globe/', import.meta.url), { recursive: true })

for (const [name, path, width, quality] of [
  ['day', 'bmng/bmng-topography-bathymetry/december/world.topo.bathy.200412.3x5400x2700.jpg', 4096, 66],
  ['night', 'imagerecords/144000/144898/BlackMarble_2016_01deg.jpg', 3600, 56],
]) {
  const res = await fetch(`${BASE}/${path}`, { signal: AbortSignal.timeout(60_000) })
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`)
  const info = await sharp(Buffer.from(await res.arrayBuffer())).resize(width, width / 2).webp({ quality })
    .toFile(new URL(`${name}.webp`, out).pathname)
  console.log(name, Math.round(info.size / 1024), 'KB')
}

const topo = JSON.parse(await readFile(new URL('../node_modules/world-atlas/countries-110m.json', import.meta.url)))
const lines = mesh(topo, topo.objects.countries).coordinates.map((l) => l.flatMap(([x, y]) => [+x.toFixed(1), +y.toFixed(1)]))
await writeFile(new URL('../src/globe/borders.json', import.meta.url), JSON.stringify(lines))
console.log(lines.length, 'border lines')
