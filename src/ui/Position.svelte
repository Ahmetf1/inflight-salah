<script lang="ts">
  import { onDestroy } from 'svelte'
  import { distanceKm } from '../engine/geo'
  import type { Fix } from '../engine/path'
  import { MIN } from '../engine/sun'
  import type { Airport } from '../flight/airports'
  import { flight } from '../flight/store.svelte'
  import { lang, span, t } from '../text/index.svelte'
  import AirportField from './AirportField.svelte'

  const s = $derived(flight.saved!)
  const place = $derived(flight.place!)
  let hours = $state<number | null>(null)
  let mins = $state<number | null>(null)
  let lat = $state<number | null>(null)
  let lon = $state<number | null>(null)
  // The route decides the hemisphere until the passenger does, so nobody has to type a minus sign.
  let ns = $state<'N' | 'S'>()
  let ew = $state<'E' | 'W'>()
  const north = $derived(ns ?? (place[0] >= 0 ? 'N' : 'S'))
  const east = $derived(ew ?? (place[1] >= 0 ? 'E' : 'W'))
  let far = $state<{ fix: Fix; km: number } | null>(null)
  const undoable = $derived(!!flight.fix && flight.fix.source !== 'gps')
  let done = $state(false)
  let error = $state<'badTime' | 'badPosition' | null>(null)
  let other = $state<Airport | null>(null)

  function apply(fix: Fix) {
    flight.setFix(fix)
    far = null
    error = null
    done = true
  }
  function byTime(e: SubmitEvent) {
    e.preventDefault()
    done = false
    const remaining = (hours ?? 0) * 60 + (mins ?? 0)
    if (remaining < 1 || remaining > 1200) return void (error = 'badTime')
    apply({ utc: Date.now(), source: 'remaining', remaining })
  }
  function byPlace(e: SubmitEvent) {
    e.preventDefault()
    done = false
    if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return void (error = 'badPosition')
    const at: [number, number] = [Math.abs(lat) * (north === 'N' ? 1 : -1), Math.abs(lon) * (east === 'E' ? 1 : -1)]
    const fix: Fix = { utc: Date.now(), source: 'seatmap', at }
    const km = flight.tooFar(at)
    error = null
    if (km) far = { fix, km }
    else apply(fix)
  }

  let watch = $state<number | null>(null)
  type Gps = 'gpsWait' | 'gpsNone' | 'gpsDenied' | 'gpsGround' | 'gpsRough' | { up: number | null; speed: number | null }
  let gps = $state<Gps | null>(null)
  const gpsText = $derived(
    gps === null ? '' : typeof gps === 'string' ? t()[gps]
    : t().gpsOk(gps.up === null ? '' : Math.round(gps.up).toLocaleString(lang.code), gps.speed === null ? '' : String(Math.round(gps.speed * 3.6))),
  )
  // Rougher than this is worse than the estimate from the take-off time.
  const ROUGH_M = 25_000
  const AIRPORT_KM = 10
  let lastUsed = 0
  function stopGps() {
    if (watch !== null) navigator.geolocation.clearWatch(watch)
    watch = null
    gps = null
  }
  function startGps() {
    if (!navigator.geolocation) return void (gps = 'gpsNone')
    gps = 'gpsWait'
    watch = navigator.geolocation.watchPosition(
      ({ coords: c, timestamp }) => {
        // Some phones leave out speed and height. Then being far from both airports is enough.
        const at: [number, number] = [c.latitude, c.longitude]
        const away = Math.min(distanceKm(at, flight.from!.at), distanceKm(at, flight.to!.at)) > 100
        const flying = (c.speed ?? 0) > 70 || (c.altitude ?? 0) > 5000 || (c.speed === null && c.altitude === null && away && inAir)
        // A phone first reports the last place it knew, which may be hours old.
        const old = Date.now() - timestamp > 2 * MIN
        if (!flying) {
          if (!old && c.accuracy < 1000 && distanceKm(at, flight.from!.at) < AIRPORT_KM) flight.notLeftYet()
          return void (gps = 'gpsGround')
        }
        if (c.accuracy > ROUGH_M) return void (gps = 'gpsRough')
        gps = { up: c.altitude, speed: c.speed }
        if (old || Date.now() - lastUsed < 30_000) return
        lastUsed = Date.now()
        // Keep the timeline where the passenger left it while new readings arrive.
        const chosen = flight.chosen
        flight.setFix({ utc: Date.now(), source: 'gps', at, track: c.heading ?? undefined })
        flight.chosen = chosen
        // Long before take-off the phone may still be on an earlier flight.
        if (!flight.fix) gps = 'gpsGround'
      },
      (e) => {
        gps = e.code === e.PERMISSION_DENIED ? 'gpsDenied' : 'gpsNone'
        if (e.code === e.PERMISSION_DENIED) stopKeepMessage()
      },
      { enableHighAccuracy: true, timeout: 300_000, maximumAge: 15_000 },
    )
  }
  function stopKeepMessage() {
    if (watch !== null) navigator.geolocation.clearWatch(watch)
    watch = null
  }
  onDestroy(stopKeepMessage)
  // The plane may land later than expected, so corrections stay possible after that.
  const inAir = $derived(flight.now > flight.path!.start && !flight.over)
</script>

<section class="card">
  <div>
    <h2>{t().position}</h2>
    <p class="small soft">{t().source[flight.fix?.source ?? (flight.fixedBefore ? 'before' : 'none')]}{#if flight.fix}, {t().ago(span(flight.now - flight.fix.utc))}{/if}.</p>
    {#if undoable}<button class="link small" onclick={() => { flight.undoFix(); done = false }}>{t().undoFix}</button>{/if}
  </div>

  <div class="gps">
    <button class="btn" onclick={watch === null ? startGps : stopGps}>{watch === null ? t().gps : t().gpsStop}</button>
    {#if gps}<p class="small" role="status">{gpsText}</p>{/if}
  </div>

  {#if inAir}
    <form onsubmit={byTime}>
      <fieldset>
        <legend class="label">{t().timeLeft}</legend>
        <div class="row tight">
          <label><input type="number" inputmode="numeric" min="0" max="20" bind:value={hours} /> {t().hours}</label>
          <label><input type="number" inputmode="numeric" min="0" max="59" bind:value={mins} /> {t().minutes}</label>
          <button class="btn">{t().update}</button>
        </div>
      </fieldset>
    </form>

    <form onsubmit={byPlace}>
      <fieldset>
        <legend class="label">{t().latLon}</legend>
        <div class="coords">
          <input type="number" step="any" inputmode="decimal" min="0" max="90" aria-label={t().lat} placeholder={t().lat} bind:value={lat} />
          <div class="pair" role="group" aria-label={t().lat}>
            <button type="button" aria-pressed={north === 'N'} onclick={() => (ns = 'N')}>{t().north}</button>
            <button type="button" aria-pressed={north === 'S'} onclick={() => (ns = 'S')}>{t().south}</button>
          </div>
          <input type="number" step="any" inputmode="decimal" min="0" max="180" aria-label={t().lon} placeholder={t().lon} bind:value={lon} />
          <div class="pair" role="group" aria-label={t().lon}>
            <button type="button" aria-pressed={east === 'W'} onclick={() => (ew = 'W')}>{t().west}</button>
            <button type="button" aria-pressed={east === 'E'} onclick={() => (ew = 'E')}>{t().east}</button>
          </div>
          <button class="btn">{t().update}</button>
        </div>
      </fieldset>
    </form>
    {#if far}
      <div class="far" role="alert">
        <p>{t().farOff(Math.round(far.km).toLocaleString(lang.code))}</p>
        <button class="btn" onclick={() => apply(far!.fix)}>{t().useAnyway}</button>
      </div>
    {/if}
    {#if error}<p class="error" role="alert">{t()[error]}</p>{/if}
    {#if done}<p role="status">✓ {t().fixed}</p>{/if}

    <details>
      <summary>{t().diverted}</summary>
      <div class="divert">
        <AirportField label={t().to} bind:value={other} />
        <button class="btn" disabled={!other || other.iata === s.to} onclick={() => { flight.divert(other!); other = null }}>{t().divert}</button>
      </div>
    </details>
  {:else}
    <p class="small soft">{t().positionHint}</p>
  {/if}
</section>

<style>
  .gps { display: grid; gap: 8px; justify-items: start; }
  fieldset { border: 0; margin: 0; padding: 0; min-width: 0; display: grid; gap: 8px; }
  legend { padding: 0; margin-bottom: 8px; }
  .tight label { display: flex; align-items: center; gap: 6px; }
  .tight input { width: 68px; }
  .coords { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; }
  .coords .btn { grid-column: 1 / -1; justify-self: start; }
  .pair { display: flex; gap: 2px; padding: 3px; border-radius: 10px; background: var(--ink); }
  .pair button { min-height: 40px; min-width: 64px; border: 0; border-radius: 8px; background: none; color: var(--soft); font-size: 0.875rem; }
  .pair button[aria-pressed='true'] { background: var(--raised); color: var(--text); font-weight: 600; }
  .far { display: grid; gap: 10px; justify-items: start; padding: 12px; border-radius: 10px; box-shadow: inset 0 0 0 1.5px var(--alert); }
  summary { min-height: 44px; display: flex; align-items: center; color: var(--soft); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .divert { display: grid; gap: 10px; padding-top: 6px; }
</style>
