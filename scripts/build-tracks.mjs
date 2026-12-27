// Daily job: turns adsb.lol's public flight archive (ODbL 1.0) into small route files.
// Streams the archive, keeps nothing on disk, and only opens aircraft registered in the chosen countries.
//   node scripts/build-tracks.mjs [YYYY-MM-DD ...]   default: every day since the last run, at most three
// Writes public/tracks/FROM-TO.json. Flights still in the air at midnight are carried to the next day's run
// through .cache/tracks-open.json.
import { mkdir, readFile, writeFile, readdir, rm } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { km, problem, withoutSpikes, HIDDEN_STOP_MINUTES, lostMinutes, TOO_FAST_KMH } from './track-check.mjs'

const AIRLINES = ['THY', 'TKJ', 'PGT'] // Turkish Airlines, AJet, Pegasus
const HEX = [[0x4b8000, 0x4bffff]] // aircraft registered in Türkiye
const MIN_MINUTES = 35
// Keep the newest flight for each two hours of the day, so early passengers get an early flight's track.
const SLOT_HOURS = 2
const MAX_AGE_DAYS = 45
// A real flight covers a gap in coverage at cruise speed. A slower gap this long hides a landing.
const GAP_SECONDS = 45 * 60
const GAP_KMH = 450
// Receivers of false GPS signals often show another place just after take-off or before landing.
const ENDS_SECONDS = 15 * 60
const JUMP_KM = 25

const out = new URL('../public/tracks/', import.meta.url)
const openFile = new URL('../.cache/tracks-open.json', import.meta.url)
const { list: airports, large } = JSON.parse(await readFile(new URL('../src/data/airports.json', import.meta.url)))
const days = process.argv.slice(2)
if (!days.length) {
  let updated = ''
  try { updated = JSON.parse(await readFile(new URL('index.json', out))).updated } catch {}
  for (let ago = 3; ago >= 1; ago--) {
    const day = new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10)
    if (day > updated) days.push(day)
  }
  if (!days.length) {
    console.log(`Already up to date (${updated})`)
    process.exit(0)
  }
}

class NotPublished extends Error {}

async function* archive(day) {
  const tag = `v${day.replaceAll('-', '.')}-planes-readsb-prod-0`
  const api = `https://api.github.com/repos/adsblol/globe_history_${day.slice(0, 4)}/releases/tags/${tag}`
  const headers = process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}
  const res = await fetch(api, { headers })
  if (res.status === 404) throw new NotPublished(`${tag} is not published yet`)
  if (!res.ok) throw new Error(`${tag}: HTTP ${res.status}`)
  const parts = (await res.json()).assets.filter((a) => a.name.includes('.tar')).sort((a, b) => a.name.localeCompare(b.name))
  if (!parts.length) throw new Error(`${tag}: no archive files`)
  for (const p of parts) {
    const r = await fetch(p.browser_download_url)
    if (!r.ok) throw new Error(`${p.name}: HTTP ${r.status}`)
    yield* r.body
  }
}

/** Yields [name, contents] for tar entries that `want` accepts, skipping the rest without copying them. */
async function* tar(chunks, want) {
  let buf = Buffer.alloc(0)
  let skip = 0
  let entry = null
  for await (const c of chunks) {
    let chunk = Buffer.from(c.buffer, c.byteOffset, c.byteLength)
    if (skip) {
      const n = Math.min(skip, chunk.length)
      skip -= n
      chunk = chunk.subarray(n)
      if (!chunk.length) continue
    }
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk
    for (;;) {
      if (!entry) {
        if (buf.length < 512) break
        const name = buf.toString('utf8', 0, 100).replace(/\0.*$/s, '')
        const size = parseInt(buf.toString('ascii', 124, 136), 8) || 0
        const file = buf[156] === 48 || buf[156] === 0
        buf = buf.subarray(512)
        const padded = Math.ceil(size / 512) * 512
        if (name && file && want(name)) entry = { name, size, padded }
        else if (padded <= buf.length) buf = buf.subarray(padded)
        else { skip = padded - buf.length; buf = Buffer.alloc(0) }
      } else {
        if (buf.length < entry.padded) break
        yield [entry.name, buf.subarray(0, entry.size)]
        buf = buf.subarray(entry.padded)
        entry = null
      }
    }
  }
}

const NEAR_KM = 45
/** The nearest airport. When the last position is still some way out, a large airport close by is the likelier one. */
function airportNear(lat, lon) {
  const near = airports
    .map((a, i) => ({ code: a[0], large: i < large, d: Math.abs(a[5] - lat) > 0.5 ? Infinity : km(lat, lon, a[5], a[6]) }))
    .filter((a) => a.d < NEAR_KM)
    .sort((a, b) => a.d - b.d)
  if (!near.length || near[0].large || near[0].d < 4) return near[0]?.code ?? null
  return (near.find((a) => a.large && a.d < near[0].d + 15) ?? near[0]).code
}

const wanted = (name) => {
  const m = /trace_full_([0-9a-f]{6})\.json$/.exec(name)
  return !!m && HEX.some(([lo, hi]) => parseInt(m[1], 16) >= lo && parseInt(m[1], 16) <= hi)
}

let open = {}
let done = null
try { open = JSON.parse(await readFile(openFile)) } catch {}
const flights = []
const rejected = {}
const reject = (why) => void (rejected[why] = (rejected[why] ?? 0) + 1)

function finish(f) {
  const [a, b] = [f.pts[0], f.pts.at(-1)]
  const minutes = (b[0] - a[0]) / 60
  if (minutes < MIN_MINUTES || a[3] > 9000 || b[3] > 9000) return
  const jumps = f.pts.some((p, i) => {
    const q = f.pts[i + 1]
    if (!q || (p[0] - a[0] > ENDS_SECONDS && b[0] - q[0] > ENDS_SECONDS)) return false
    const d = km(p[1], p[2], q[1], q[2])
    return d > JUMP_KM && d / ((q[0] - p[0]) / 3600) > TOO_FAST_KMH
  })
  if (jumps) return reject('false position near an airport')
  const from = airportNear(a[1], a[2])
  const to = airportNear(b[1], b[2])
  if (!from || !to || from === to) return
  // One point about every ten minutes, plus both sides of any gap in coverage.
  const keep = [a]
  f.pts.forEach((p, i) => {
    const next = f.pts[i + 1]
    if (p[0] - keep.at(-1)[0] >= 600 || (next && next[0] - p[0] > 600) || !next) keep.push(p)
  })
  const start = new Date(a[0] * 1000).toISOString()
  const flight = {
    callsign: f.callsign, date: start.slice(0, 10), takeoff: start.slice(11, 16), minutes: Math.round(minutes),
    points: withoutSpikes(keep.map((p) => [+((p[0] - a[0]) / (b[0] - a[0])).toFixed(4), +p[1].toFixed(2), +p[2].toFixed(2)]), minutes),
  }
  const why = problem(flight)
  if (why) return reject(why)
  flights.push({ from, to, ...flight })
}

/** Splits one aircraft's day into flights. */
function follow(hex, data, carriedOver) {
  let f = carriedOver ?? null
  for (const t of data.trace) {
    const [dt, lat, lon, alt] = t
    const callsign = t[8]?.flight?.trim()
    const time = Math.round(data.timestamp + dt)
    if (alt === 'ground') {
      if (f) finish(f)
      f = null
      continue
    }
    if (typeof alt !== 'number') continue
    const last = f?.pts.at(-1)
    const silent = last ? time - last[0] : 0
    const across = silent > GAP_SECONDS ? km(last[1], last[2], lat, lon) : 0
    if (silent > 7 * 3600 || (silent > GAP_SECONDS && (across / (silent / 3600) < GAP_KMH || lostMinutes(silent / 60, across) > HIDDEN_STOP_MINUTES))) {
      if (last[3] < 9000) finish(f)
      f = null
    }
    // A long silence that starts and ends low is a landing and a new take-off out of coverage.
    else if (silent > 1200 && alt < 9000 && last[3] < 9000) {
      finish(f)
      f = null
    }
    f ??= { callsign: '', pts: [] }
    if (callsign && !f.callsign) f.callsign = callsign
    f.pts.push([time, lat, lon, alt])
  }
  if (!f) return
  if (f.pts.at(-1)[3] < 9000) finish(f)
  else open[hex] = { ...f, pts: f.pts.filter((_, i, all) => i % 20 === 0 || i === all.length - 1) }
}

for (const day of days) {
  let seen = 0
  let broken = 0
  const carried = open
  open = {}
  const started = Date.now()
  try {
    for await (const [name, gz] of tar(archive(day), wanted)) {
      seen++
      const hex = name.slice(-11, -5)
      let data
      try { data = JSON.parse(gz[0] === 0x1f ? gunzipSync(gz) : gz) } catch { continue }
      try {
        follow(hex, data, carried[hex])
      } catch (e) {
        if (++broken > seen * 0.02 + 5) throw e
      }
    }
  } catch (e) {
    if (!(e instanceof NotPublished)) throw e
    // Keep what the earlier days gave. The next run continues from here.
    console.warn(e.message)
    open = carried
    break
  }
  done = day
  console.log(`${day}: ${seen} aircraft, ${flights.length} flights so far, ${Object.keys(open).length} still flying, ${broken} unreadable, ${Math.round((Date.now() - started) / 1000)} s`)
  if (!seen) throw new Error(`${day}: no matching aircraft, has the archive format changed?`)
}

if (!done) process.exit(0)
const trackFile = (flights) => JSON.stringify({ source: 'https://adsb.lol, Open Database License 1.0, http://opendatacommons.org/licenses/odbl/1.0/', flights })
await mkdir(out, { recursive: true })
await mkdir(new URL('../.cache/', import.meta.url), { recursive: true })
const byRoute = new Map()
for (const f of flights)
  if (AIRLINES.some((a) => f.callsign.startsWith(a))) byRoute.set(`${f.from}-${f.to}`, [...(byRoute.get(`${f.from}-${f.to}`) ?? []), f])
for (const [route, fresh] of byRoute) {
  const file = new URL(`${route}.json`, out)
  let old = []
  try { old = JSON.parse(await readFile(file)).flights } catch {}
  const all = [...fresh, ...old.filter((o) => !fresh.some((f) => f.callsign === o.callsign && f.date === o.date))]
    .sort((a, b) => `${b.date}${b.takeoff}`.localeCompare(`${a.date}${a.takeoff}`))
  const oldest = new Date(Date.parse(all[0].date) - MAX_AGE_DAYS * 86_400_000).toISOString().slice(0, 10)
  const slots = new Set()
  const kept = all.filter((f) => {
    const slot = Math.floor(+f.takeoff.slice(0, 2) / SLOT_HOURS)
    return f.date >= oldest && !slots.has(slot) && slots.add(slot)
  })
  await writeFile(file, trackFile(kept))
}
await writeFile(openFile, JSON.stringify(open))

// The checks may have become stricter since an older flight was saved.
const files = []
for (const name of (await readdir(out)).filter((f) => /^[A-Z]{3}-[A-Z]{3}\.json$/.test(f))) {
  const file = new URL(name, out)
  const old = JSON.parse(await readFile(file)).flights
  const good = old.filter((f) => !problem(f))
  if (good.length) files.push(name)
  if (good.length === old.length) continue
  console.log(`${name}: removed ${old.filter((f) => problem(f)).map((f) => `${f.callsign} ${f.date} (${problem(f)})`).join(', ')}`)
  if (good.length) await writeFile(file, trackFile(good))
  else await rm(file)
}
await writeFile(new URL('index.json', out), JSON.stringify({ updated: done, routes: files.map((f) => f.slice(0, 7)) }))
console.log('Rejected:', rejected)
console.log(`${byRoute.size} routes updated, ${files.length} in total`)
