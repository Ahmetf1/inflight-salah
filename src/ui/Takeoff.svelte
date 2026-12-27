<script lang="ts">
  import { DAY, MIN } from '../engine/sun'
  import { localToUtc, utcToLocal } from '../flight/clock'
  import { flight } from '../flight/store.svelte'
  import { city, lang, t } from '../text/index.svelte'

  const s = $derived(flight.saved!)
  const from = $derived(flight.from!)
  // svelte-ignore state_referenced_locally
  let time = $state(utcToLocal(flight.saved!.takeoff ?? flight.saved!.planned, flight.from!.tz).time)

  // The passenger types a clock time only. Planes hardly ever leave early but can be many hours late.
  const EARLIEST = 3 * 60 * MIN
  const day = $derived(utcToLocal(s.planned, from.tz).date)
  const tookOffOn = $derived(s.takeoff && new Date(s.takeoff).toLocaleDateString(lang.code, { timeZone: from.tz, weekday: 'long', day: 'numeric', month: 'long' }))
  const ask = $derived(!flight.timed)

  function save(e: SubmitEvent) {
    e.preventDefault()
    if (!time) return
    const options = [-1, 0, 1, 2, 3].map((d) => localToUtc(new Date(Date.parse(day) + d * DAY).toISOString().slice(0, 10), time, from.tz)).filter((utc) => utc >= s.planned - EARLIEST)
    // The question is about the past, so after a long delay the latest day that fits is meant.
    flight.setTakeoff(options.findLast((utc) => utc <= Date.now() + 5 * MIN) ?? options[0])
  }
  function justNow() {
    const utc = Math.floor(Date.now() / MIN) * MIN
    time = utcToLocal(utc, from.tz).time
    flight.setTakeoff(utc)
  }
</script>

<section class={['card', { ask }]}>
  <div>
    <h2>{t().tookOff}</h2>
    {#if tookOffOn}<p class="small soft">{tookOffOn}</p>
    {:else if ask}<p class="small soft">{flight.fix ? t().leftEarly : t().notConfirmed}</p>{/if}
  </div>
  <form class="row" onsubmit={save}>
    <label class="field"><span>{t().localTime(city(from))}</span><input type="time" bind:value={time} required /></label>
    <button class={['btn', { main: ask }]}>{t().set}</button>
    <button class="btn" type="button" onclick={justNow}>{t().tookOffNow}</button>
  </form>
</section>

<style>
  .ask { box-shadow: inset 0 0 0 1.5px var(--alert); }
  .row { align-items: end; }
  .field { flex: 1 1 120px; }
  .btn { min-height: 46px; }
</style>
