import { errorAt, positionAt, trackAt, type Path } from '../engine/path'
import { clockHour, qiblaFrom, type Qibla } from '../engine/qibla'
import { MIN, RAD, sunHighest } from '../engine/sun'
import { isPrayer, timeline, type Segment } from '../engine/timeline'
import { utcToLocal } from '../flight/clock'
import { flight } from '../flight/store.svelte'
import { city, segmentName, t } from '../text/index.svelte'
import { phaseColor, planeShape } from './colors'

const LATE = [0, 30, 60, 90]
const [INK, TEXT, SOFT, QIBLA, ALERT] = ['#0b0e18', '#edf0fa', '#a7b0cc', '#54e0b0', '#ffb454']
const EDGE = 40
const COLUMN = 250
const LINE = 21
// A range narrower than this is not worth printing.
const WIDE = 10 * MIN
const DIAL = 80

const qiblaAt = (path: Path, utc: number) => qiblaFrom(positionAt(path, utc), trackAt(path, utc), errorAt(path, utc), false)
/** Qibla over a prayer time, leaving out the turns just after take-off and before landing. */
function qiblaDuring(path: Path, start: number, end: number): string {
  const inCruise = (utc: number) => Math.max(path.start + 15 * MIN, Math.min(path.landing - 25 * MIN, utc))
  const [a, b] = [qiblaAt(path, inCruise(start)), qiblaAt(path, inCruise(end))]
  const [x, y] = [clockHour(a.relative), clockHour(b.relative)]
  return a.hidden ? (b.hidden ? t().qiblaGone(a.near || b.near) : t().qiblaGoneThen(y, a.near)) : b.hidden ? t().qiblaThenGone(x, b.near) : t().qiblaShort(x, y)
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
  const known = s.takeoff || flight.fix || s.turn
  const columns = (known ? [0] : LATE).map((late) => {
    const path = known ? flight.path! : flight.pathFrom(base + late * MIN)!
    return { late, path, segments: timeline(path).filter((x) => isPrayer(x.phase)) }
  })
  const at = (utc: number) => utcToLocal(utc, from.tz).time
  /** The lines under the name of a prayer, each with its colour. */
  const lines = (path: Path, seg: Segment): [string, string][] => {
    // Take-off and landing are not when the prayer time itself begins or ends.
    const first = seg.start <= path.start
    const lasts = seg.end >= path.landing
    const begins = first ? t().atTakeoff : at(seg.start)
    const early = seg.breaks[0]?.[0]
    const wide = ([a, b]: [number, number]) => b - a >= WIDE
    return [
      [lasts ? `${begins} (${after(seg.start - path.start)})` : `${begins} – ${at(seg.end)}`, TEXT],
      [lasts ? t().lastsToLanding : `${after(seg.start - path.start)} – ${after(seg.end - path.start)}`, SOFT],
      ...(!first && wide(seg.startRange) ? [[t().beginsRange(at(seg.startRange[0]), at(seg.startRange[1])), SOFT] as [string, string]] : []),
      ...(early && (lasts || early < seg.endRange[0]) ? [[t().earliestEnd(at(early)), ALERT] as [string, string]] : []),
      ...(!lasts && wide(seg.endRange) ? [[t().endsRange(at(seg.endRange[0]), at(seg.endRange[1])), SOFT] as [string, string]] : []),
      ...(!first && seg.uncertain ? [[t().mayNot, ALERT] as [string, string]] : []),
      [qiblaDuring(path, seg.start, seg.end), QIBLA],
    ]
  }

  // The direction depends on how long the plane has flown, so one set of dials serves every departure time.
  const { path } = columns[0]
  const length = path.landing - path.start
  // After a change of destination only the way from there on matters. The first picture shows it just after the turn.
  const turn = s.turn ? Math.max(0, s.turn.utc - path.start) : 0
  const step = (length - turn <= 240 * MIN ? 30 : 60) * MIN
  const dials: { x: number; q: Qibla }[] = []
  for (let x = turn && turn + 10 * MIN; x < length; x += step) dials.push({ x, q: qiblaAt(path, path.start + x) })
  const shown = dials.filter(({ q }) => !q.hidden)
  const accuracy = shown.length ? `${t().qiblaFrom}. ${t().give(Math.max(...shown.map(({ q }) => q.spread)))}.` : `${t().qiblaGone(dials.some(({ q }) => q.near))}.`

  const W = Math.max(720, EDGE * 2 + columns.length * COLUMN)
  const perRow = Math.floor((W - EDGE * 2) / DIAL)
  // Rows have the same height across the columns, as tall as the fullest cell.
  const rows = Array.from({ length: Math.max(...columns.map((c) => c.segments.length)) }, (_, r) =>
    Math.max(...columns.map((c) => (c.segments[r] ? lines(c.path, c.segments[r]).length : 0))) * LINE + 42)
  const top = (r: number) => 214 + rows.slice(0, r).reduce((a, b) => a + b, 0)
  const tableEnd = top(rows.length) - 14
  const dialsEnd = tableEnd + (dials.length ? 74 : 0) + Math.ceil(shown.length && dials.length / perRow) * 104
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
  const ours = (x: Segment) => x.estimated && x.at[0] < 0 && (x.phase === 'fajr' || x.phase === 'isha')
  const estimates = [
    has((x) => x.estimated && !ours(x)) && R.estimated,
    ...(['maghrib', 'isha'] as const).map((p) => has((x) => x.phase === p && x.endEstimated && !x.estimated && x.at[0] >= 0) && R.endEstimated(t().phase[p])),
    has((x) => ours(x) || (x.at[0] < 0 && x.endEstimated && x.phase === 'maghrib')) && R.ownEstimate,
  ].filter(Boolean)
  const notes = [
    has((x) => x.phase === 'maghrib' && sunHighest(x.start, x.at[0]) >= -5) && `${t().phase.maghrib}: ${R.maghribNote}`,
    has((x) => x.nth > 0) && `“${t().again}”: ${R.returned}`,
    ...estimates,
    estimates.length > 0 && R.whyEstimated,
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
  text(`${t().imageTitle}. ${utcToLocal(base, from.tz).date}. ${t().localTime(city(from))}.${s.turn ? ` ${t().newDestination(at(s.turn.utc))}` : ''}`, EDGE, 92, SOFT, W - EDGE * 2)

  columns.forEach((c, i) => {
    const x = EDGE + i * COLUMN
    font(17, 650)
    text(flight.fix ? t().corrected(at(flight.fix.utc)) : known ? t().takeoff : c.late ? t().late(c.late) : t().onTime, x, 146)
    font(16)
    text(`${from.iata} ${at(c.path.start)} – ${at(c.path.landing)} ${to.iata}`, x, 170, SOFT)
    c.segments.forEach((seg, r) => {
      const y = top(r)
      const under = lines(c.path, seg)
      g.fillStyle = phaseColor[seg.phase]
      g.fillRect(x, y - 15, 5, under.length * LINE + 17)
      font(20, 650)
      text(`${segmentName(seg)}${seg.nth ? `, ${t().again}` : ''}${seg.estimated ? ` (${t().estimated})` : ''}`, x + 16, y, TEXT, COLUMN - 28)
      font(16)
      under.forEach(([line, color], n) => text(line, x + 16, y + 22 + n * LINE, color, COLUMN - 28))
    })
  })

  if (dials.length) {
    font(17, 650)
    text(t().qiblaHours, EDGE, tableEnd + 24)
    font(14)
    text(accuracy, EDGE, tableEnd + 46, SOFT, W - EDGE * 2)
  }
  const plane = new Path2D(planeShape)
  if (shown.length) dials.forEach(({ x, q }, i) => {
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
