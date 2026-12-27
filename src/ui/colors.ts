import type { Phase } from '../engine/times'

/** The plane seen from above, nose up, about 150 units long. */
export const planeShape =
  'M0-74C6-74 10-62 10-50V-20L62 14V24L10 8V44L26 58V65L0 58L-26 65V58L-10 44V8L-62 24V14L-10-20V-50C-10-62-6-74 0-74Z'

/** One colour per part of the day, used by the timeline, the route on the globe and the zones. */
export const phaseColor: Record<Phase, string> = {
  isha: '#4a5cc4',
  fajr: '#9d8df1',
  forenoon: '#e9e2c8',
  dhuhr: '#7cc4ea',
  asr: '#f0b545',
  sunset: '#ee7f45',
  maghrib: '#e0587c',
}
