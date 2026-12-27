import { utcToLocal } from '../flight/clock'
import { flight } from '../flight/store.svelte'
import { city } from '../text/index.svelte'

/** Which city's clock the site shows times in. */
export const shown = $state<{ zone: 'from' | 'to' }>({ zone: 'from' })
export const clockCity = () => {
  const a = shown.zone === 'from' ? flight.from : flight.to
  return a ? city(a) : ''
}
export const clock = (utc: number) => utcToLocal(utc, (shown.zone === 'from' ? flight.from : flight.to)?.tz ?? 'UTC').time
