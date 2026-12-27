import { buildPath, errorAt, positionAt, trackAt, type Path } from '../engine/path'
import { clockHour, qiblaFrom, type Qibla } from '../engine/qibla'
import { MIN, RAD } from '../engine/sun'
import { isPrayer, timeline, type Segment } from '../engine/timeline'
import { utcToLocal } from '../flight/clock'
import { flight } from '../flight/store.svelte'
import { city, segmentName, t } from '../text/index.svelte'
import { phaseColor, planeShape } from './colors'

const LATE = [0, 30, 60, 90]
const [INK, TEXT, SOFT, QIBLA] = ['#0b0e18', '#edf0fa', '#a7b0cc', '#54e0b0']
const EDGE = 40
const COLUMN = 250
const ROW = 108
const DIAL = 80

const qiblaAt = (path: Path, utc: number) => qiblaFrom(positionAt(path, utc), trackAt(path, utc), errorAt(path, utc), false)
/** Qibla over a prayer time, leaving out the turns just after take-off and before landing. */
function qiblaDuring(path: Path, start: number, end: number): string {
  const inCruise = (utc: number) => Math.max(path.start + 15 * MIN, Math.min(path.landing - 25 * MIN, utc))
  const [a, b] = [qiblaAt(path, inCruise(start)), qiblaAt(path, inCruise(end))]
  const [x, y] = [clockHour(a.relative), clockHour(b.relative)]
  return a.hidden ? (b.hidden ? t().qiblaNear : t().qiblaNearThen(y)) : b.hidden ? t().qiblaThenNear(x) : t().qiblaShort(x, y)
}
const after = (ms: number) => {
  const m = Math.round(ms / MIN)
  return `+${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
}

/** Draws a timetable that still helps if the browser loses the saved flight. */
export async function backupImage(): Promise<Blob | null> {
  const { saved: s, from, to } = flight
  if (!s || !from || !to) return null
  const base = s.takeoff ?? s.planned
  // A corrected position beats any plan, so the image then shows the same path as the screen.
  const columns = (s.takeoff || s.fix ? [0] : LATE).map((late) => {
    const path = s.fix ? flight.path! : buildPath({ from: from.at, to: to.at, takeoff: base + late * MIN, minutes: s.minutes, route: s.route })
    return { late, path, segments: timeline(path).filter((x) => isPrayer(x.phase)) }
  })

  // The direction depends on how long the plane has flown, so one set of dials serves every departure time.
  const { path } = columns[0]
  const length = path.landing - path.start
  const step = (length <= 240 * MIN ? 30 : 60) * MIN
  const dials: { x: number; q: Qibla }[] = []
  for (let x = 0; x < length; x += step) dials.push({ x, q: qiblaAt(path, path.start + x) })
  const spread = Math.max(...dials.map(({ q }) => (q.hidden ? 0 : q.spread)))

  const W = Math.max(720, EDGE * 2 + columns.length * COLUMN)
  const perRow = Math.floor((W - EDGE * 2) / DIAL)
  const tableEnd = 200 + Math.max(...columns.map((c) => c.segments.length)) * ROW
  const dialsEnd = tableEnd + 74 + Math.ceil(dials.length / perRow) * 104
  const canvas = document.createElement('canvas')
  const g = canvas.getContext('2d')!
  const font = (size: number, weight = 400) => (g.font = `${weight} ${size}px "Hanken Grotesk Variable", system-ui, sans-serif`)
  const text = (str: string, x: number, y: number, color = TEXT, max?: number) => {
    g.fillStyle = color
    g.fillText(str, x, y, max)
  }

  font(14)
  const note: string[] = ['']
  const has = (test: (x: Segment) => boolean) => columns.some((c) => c.segments.some(test))
  const R = t().relig
  const notes = [
    has((x) => x.phase === 'maghrib') && `${t().phase.maghrib}: ${R.maghribNote}`,
    has((x) => x.nth > 0) && `“${t().again}”: ${R.returned}`,
    has((x) => x.estimated) && (columns.some((c) => c.segments.some((x) => x.estimated && x.at[0] < 0)) ? R.ownEstimate : R.estimated),
    R.disclaimer,
  ]
  for (const word of notes.filter(Boolean).join(' ').split(' ')) {
    const longer = `${note.at(-1)} ${word}`.trim()
    if (g.measureText(longer).width > W - EDGE * 2) note.push(word)
    else note[note.length - 1] = longer
  }
  const H = dialsEnd + 24 + note.length * 20 + 20
  canvas.width = W * 2
  canvas.height = H * 2
  g.scale(2, 2)
  g.fillStyle = INK
  g.fillRect(0, 0, W, H)

  font(30, 700)
  text(`${city(from)} → ${city(to)}`, EDGE, 62)
  font(17)
  text(`${t().imageTitle}. ${utcToLocal(base, from.tz).date}. ${t().localTime(city(from))}.`, EDGE, 92, SOFT, W - EDGE * 2)

  const at = (utc: number) => utcToLocal(utc, from.tz).time
  columns.forEach((c, i) => {
    const x = EDGE + i * COLUMN
    font(17, 650)
    text(s.fix ? t().corrected(at(s.fix.utc)) : s.takeoff ? t().takeoff : c.late ? t().late(c.late) : t().onTime, x, 146)
    font(16)
    text(`${from.iata} ${at(c.path.start)} – ${at(c.path.landing)} ${to.iata}`, x, 170, SOFT)
    c.segments.forEach((seg, r) => {
      const y = 214 + r * ROW
      g.fillStyle = phaseColor[seg.phase]
      g.fillRect(x, y - 15, 5, 80)
      font(20, 650)
      text(`${segmentName(seg)}${seg.nth ? `, ${t().again}` : ''}${seg.estimated ? ` (${t().estimated})` : ''}`, x + 16, y, TEXT, COLUMN - 28)
      font(16)
      // Take-off and landing are not when the prayer time itself begins or ends.
      const begins = seg.start <= c.path.start ? t().atTakeoff : at(seg.start)
      const lasts = seg.end >= c.path.landing
      text(lasts ? `${begins} (${after(seg.start - c.path.start)})` : `${begins} – ${at(seg.end)}`, x + 16, y + 22, TEXT, COLUMN - 28)
      text(lasts ? t().lastsToLanding : `${after(seg.start - c.path.start)} – ${after(seg.end - c.path.start)}`, x + 16, y + 43, SOFT, COLUMN - 28)
      text(qiblaDuring(c.path, seg.start, seg.end), x + 16, y + 64, QIBLA, COLUMN - 28)
    })
  })

  font(17, 650)
  text(t().qiblaHours, EDGE, tableEnd + 24)
  font(14)
  text(`${t().qiblaFrom}. ${t().give(spread)}.`, EDGE, tableEnd + 46, SOFT, W - EDGE * 2)
  const plane = new Path2D(planeShape)
  dials.forEach(({ x, q }, i) => {
    g.save()
    g.translate(EDGE + 32 + (i % perRow) * DIAL, tableEnd + 94 + Math.floor(i / perRow) * 104)
    g.beginPath()
    g.arc(0, 0, 31, 0, 2 * Math.PI)
    g.strokeStyle = '#2a3350'
    g.stroke()
    g.save()
    g.scale(0.36, 0.36)
    g.fillStyle = '#39456e'
    g.fill(plane)
    g.restore()
    if (!q.hidden) {
      const [dx, dy] = [Math.sin(q.relative * RAD) * 27, -Math.cos(q.relative * RAD) * 27]
      g.strokeStyle = g.fillStyle = QIBLA
      g.lineWidth = 3
      g.lineCap = 'round'
      g.beginPath()
      g.moveTo(0, 0)
      g.lineTo(dx, dy)
      g.stroke()
      g.beginPath()
      g.arc(dx, dy, 4.5, 0, 2 * Math.PI)
      g.fill()
    }
    g.textAlign = 'center'
    font(14, 600)
    text(after(x), 0, 50, q.hidden ? SOFT : TEXT)
    g.restore()
  })

  font(14)
  note.forEach((l, i) => text(l, EDGE, dialsEnd + 24 + i * 20, SOFT))
  return new Promise((done) => canvas.toBlob(done, 'image/png'))
}
