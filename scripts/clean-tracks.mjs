// Runs before every build: drops saved flights that no longer pass the checks, and lists the route files that are left.
//   node scripts/clean-tracks.mjs
import { readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { problem } from './track-check.mjs'

const dir = new URL('../public/tracks/', import.meta.url)
const indexFile = new URL('index.json', dir)
const { updated } = JSON.parse(await readFile(indexFile))
const routes = []
for (const name of (await readdir(dir)).filter((f) => /^[A-Z]{3}-[A-Z]{3}\.json$/.test(f)).sort()) {
  const file = new URL(name, dir)
  const saved = JSON.parse(await readFile(file))
  const good = saved.flights.filter((f) => !problem(f))
  if (good.length) routes.push(name.slice(0, 7))
  if (good.length === saved.flights.length) continue
  console.log(`${name}: removed ${saved.flights.filter((f) => problem(f)).map((f) => `${f.callsign} ${f.date} (${problem(f)})`).join(', ')}`)
  if (good.length) await writeFile(file, JSON.stringify({ ...saved, flights: good }))
  else await rm(file)
}
await writeFile(indexFile, JSON.stringify({ updated, routes }))
console.log(`${routes.length} routes`)
