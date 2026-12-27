// What a real flight can look like. Used when tracks are collected, on tracks saved earlier, and in the tests.

// Faster than any airliner with a tailwind, so one of the two positions is false.
export const TOO_FAST_KMH = 1280
// Time a flight may lose in a gap in coverage, compared with flying straight on. More than this hides a stop.
// The most a real flight lost on 24 and 25 December 2026 was 55.
export const HIDDEN_STOP_MINUTES = 75
const CRUISE_KMH = 850
// Possible with a strong tailwind, but not just before or after a slow stretch.
const SUSPECT_KMH = 1080

const R = Math.PI / 180
export const km = (a, b, c, d) => {
  const h = Math.sin(((c - a) * R) / 2) ** 2 + Math.cos(a * R) * Math.cos(c * R) * Math.sin(((d - b) * R) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}
export const lostMinutes = (minutes, distance) => minutes - (distance / CRUISE_KMH) * 60

const between = (p, q) => km(p[1], p[2], q[1], q[2])

/** Leaves out positions that are reached far too fast and left far too slowly, or the other way round. */
export function withoutSpikes(points, minutes) {
  // Two positions within a minute say nothing about speed.
  const out = points.filter((p, i) => !i || i === points.length - 1 || (p[0] - points[i - 1][0]) * minutes >= 1)
  const speed = (i) => (out[i] && out[i + 1] ? (between(out[i], out[i + 1]) / ((out[i + 1][0] - out[i][0]) * minutes)) * 60 : NaN)
  const legs = out.map((_, i) => speed(i)).filter((x) => x > 0).sort((x, y) => x - y)
  const usual = legs[legs.length >> 1]
  for (let i = 1; i < out.length - 1; ) {
    const [before, after] = [speed(i - 1), speed(i)]
    // The fast part must also stand out from the flight on its other side, so a tailwind before a descent stays.
    const tooFar = (fast, slow, beside) => fast > SUSPECT_KMH && fast > 1.4 * beside && slow < 0.75 * usual
    if (tooFar(before, after, speed(i - 2)) || tooFar(after, before, speed(i + 1))) out.splice(i, 1)
    else i++
  }
  return out
}

/** Why a saved flight cannot be real, or an empty string. Points are [share of the time, latitude, longitude]. */
export function problem({ minutes, points }) {
  for (let i = 0; i < points.length; i++) {
    const j = points.findIndex((p, k) => k > i && (p[0] - points[i][0]) * minutes >= 5)
    if (j > 0 && (between(points[i], points[j]) / ((points[j][0] - points[i][0]) * minutes)) * 60 > TOO_FAST_KMH) return 'false position'
    const next = points[i + 1]
    if (next && lostMinutes((next[0] - points[i][0]) * minutes, between(points[i], next)) > HIDDEN_STOP_MINUTES) return 'hidden stop'
  }
  if (minutes > 1.6 * (((between(points[0], points.at(-1)) * 1.04) / 800) * 60 + 25)) return 'too long for the distance'
  return ''
}
