<script lang="ts">
  import { DAY, MIN } from '../engine/sun'
  import { localToUtc, utcToLocal } from '../flight/clock'
  import { flight } from '../flight/store.svelte'
  import { city, t } from '../text/index.svelte'

  const s = $derived(flight.saved!)
  const from = $derived(flight.from!)
  // svelte-ignore state_referenced_locally
  let time = $state(utcToLocal(flight.saved!.takeoff ?? flight.saved!.planned, flight.from!.tz).time)

  /** The clock time nearest to the planned take-off, so a delay past midnight still works. */
  function save(e: SubmitEvent) {
    e.preventDefault()
    if (!time) return
    const day = utcToLocal(s.planned, from.tz).date
    const options = [-1, 0, 1].map((d) => localToUtc(new Date(Date.parse(day) + d * DAY).toISOString().slice(0, 10), time, from.tz))
    flight.setTakeoff(options.sort((a, b) => Math.abs(a - s.planned) - Math.abs(b - s.planned))[0])
  }
  function justNow() {
    const utc = Math.floor(Date.now() / MIN) * MIN
    time = utcToLocal(utc, from.tz).time
    flight.setTakeoff(utc)
  }
</script>

<section class={['card', { ask: !s.takeoff }]}>
  <div>
    <h2>{t().tookOff}</h2>
    {#if !s.takeoff}<p class="small soft">{t().notConfirmed}</p>{/if}
  </div>
  <form class="row" onsubmit={save}>
    <label class="field"><span>{t().localTime(city(from))}</span><input type="time" bind:value={time} required /></label>
    <button class={['btn', { main: !s.takeoff }]}>{t().set}</button>
    <button class="btn" type="button" onclick={justNow}>{t().tookOffNow}</button>
  </form>
</section>

<style>
  .ask { box-shadow: inset 0 0 0 1.5px var(--alert); }
  .row { align-items: end; }
  .field { flex: 1 1 120px; }
  .btn { min-height: 46px; }
</style>
