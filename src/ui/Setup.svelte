<script lang="ts">
  import type { Airport } from '../flight/airports'
  import { findFlight } from '../flight/lookup'
  import { flight } from '../flight/store.svelte'
  import { t } from '../text/index.svelte'
  import AirportField from './AirportField.svelte'
  import { count } from './count'

  let number = $state('')
  let callsign = $state<string>()
  let stops = $state<Airport[]>([])
  let from = $state<Airport | null>(null)
  let to = $state<Airport | null>(null)
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
  let date = $state(today)
  let depart = $state('')
  let arrive = $state('')
  let busy = $state<'find' | 'save' | null>(null)
  let message = $state<'notFound' | 'lookupFailed' | null>(null)
  let error = $state<'chooseBoth' | 'sameAirport' | 'chooseTime' | null>(null)
  // Airports that came from a flight number, so the next lookup may replace them.
  let lookedUp = $state(false)

  function fill(a: Airport, b: Airport) {
    [from, to] = [a, b]
    lookedUp = true
    stops = []
  }

  async function find(e: SubmitEvent) {
    e.preventDefault()
    if (!number.trim()) return
    busy = 'find'
    message = null
    stops = []
    if (lookedUp) from = to = null
    lookedUp = false
    callsign = undefined
    try {
      const found = await findFlight(number)
      if (!found) message = 'notFound'
      else {
        callsign = found.callsign
        if (found.stops.length === 2) fill(found.stops[0], found.stops[1])
        else stops = found.stops
      }
    } catch {
      message = 'lookupFailed'
    }
    busy = null
  }

  async function save(e: SubmitEvent) {
    e.preventDefault()
    error = !from || !to ? 'chooseBoth' : from.iata === to.iata ? 'sameAirport' : !date || !depart ? 'chooseTime' : null
    if (error || !from || !to) return
    busy = 'save'
    await flight.create({ from, to, date, depart, arrive: arrive || undefined, callsign })
    count('flight-saved')
    busy = null
  }
</script>

<div class="setup">
  <header>
    <h1>{t().title}</h1>
    <p class="soft">{t().tagline}</p>
  </header>

  <section class="card" aria-label={t().newFlight}>
    <form class="find" onsubmit={find}>
      <label class="field"><span>{t().flightNumber}</span>
        <input bind:value={number} placeholder="TK 1" autocapitalize="characters" autocomplete="off" spellcheck="false" />
      </label>
      <button class="btn" disabled={busy !== null || !number.trim()}>{busy === 'find' ? t().finding : t().find}</button>
      <p class="small soft" role="status">{t()[message ?? 'flightHint']}</p>
    </form>

    {#if stops.length > 2}
      <div class="stops">
        <p>{t().manyStops}</p>
        <div class="row">
          {#each stops.slice(1) as stop, i}
            <button class="btn" onclick={() => fill(stops[i], stop)}>{stops[i].iata} → {stop.iata}</button>
          {/each}
        </div>
      </div>
    {/if}

    <form class="grid" onsubmit={save} novalidate>
      <AirportField label={t().from} bind:value={from} />
      <AirportField label={t().to} bind:value={to} right />
      <label class="field wide"><span>{t().date}</span><input type="date" bind:value={date} /></label>
      <label class="field"><span>{t().depart}</span><input type="time" bind:value={depart} /></label>
      <label class="field"><span>{t().arrive}</span><input type="time" bind:value={arrive} aria-describedby="arrive-hint" /></label>
      <p class="small soft wide" id="arrive-hint">{t().arriveHint}</p>
      {#if error}<p class="error wide" role="alert">{t()[error]}</p>{/if}
      <button class="btn main wide" disabled={busy !== null}>{busy === 'save' ? t().saving : t().save}</button>
    </form>
  </section>
</div>

<style>
  .setup { display: grid; gap: 20px; }
  header { display: grid; gap: 8px; }
  h1 { font-size: clamp(2rem, 7vw, 2.75rem); line-height: 1.05; font-weight: 700; letter-spacing: -0.02em; }
  .find { display: grid; grid-template-columns: 1fr auto; gap: 8px 10px; align-items: end; padding-bottom: 16px; border-bottom: 1px solid var(--line); }
  .find .btn { min-height: 46px; }
  .find p { grid-column: 1 / -1; }
  .stops { display: grid; gap: 10px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 12px; align-items: end; }
  .wide { grid-column: 1 / -1; }
  #arrive-hint { margin-top: -8px; }
</style>
