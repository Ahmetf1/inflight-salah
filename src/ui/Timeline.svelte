<script lang="ts">
  import { MIN } from '../engine/sun'
  import { isPrayer } from '../engine/timeline'
  import { flight } from '../flight/store.svelte'
  import { city, span, t } from '../text/index.svelte'
  import { clock, clockCity, shown } from './clock.svelte'
  import { phaseColor } from './colors'

  const path = $derived(flight.path!)
  const total = $derived(path.landing - path.start)
  const rows = $derived(flight.segments.filter((s) => s.phase !== 'forenoon'))
</script>

<section class="card">
  <div class="head">
    <h2>{t().timeline}</h2>
    <div class="zones" role="group" aria-label={t().localTime(clockCity())}>
      {#each ['from', 'to'] as const as z}
        <button aria-pressed={shown.zone === z} onclick={() => (shown.zone = z)}>{t().localTime(city(flight[z]!))}</button>
      {/each}
    </div>
  </div>

  <div class="strip">
    <div class="sky" aria-hidden="true">
      {#each flight.segments as s}<i style:flex-grow={s.end - s.start} style:background={phaseColor[s.phase]}></i>{/each}
    </div>
    <input type="range" min={path.start} max={path.landing} step={MIN} value={flight.at} aria-label={t().scrub}
      aria-valuetext="{clock(flight.at)}, {span(flight.at - path.start)}"
      oninput={(e) => (flight.chosen = +e.currentTarget.value)} />
    <div class="ends soft small"><span><b>{flight.from!.iata}</b> <time>{clock(path.start)}</time></span>
      {#if !flight.live}<button class="link" onclick={() => (flight.chosen = null)}>{t().live}</button>{/if}
      <span><time>{clock(path.landing)}</time> <b>{flight.to!.iata}</b></span></div>
  </div>

  <ol>
    {#each rows as s}
      {const first = $derived(s.start <= path.start)}
      {const wide = $derived(s.startRange[1] - s.startRange[0] >= 10 * MIN)}
      <li class={{ now: flight.at >= s.start && flight.at < s.end }}>
        <button onclick={() => (flight.chosen = Math.max(s.start, path.start))}>
          <i style:background={phaseColor[s.phase]} style:width="{Math.max(4, ((s.end - s.start) / total) * 72)}px"></i>
          <span class="name">{t().phase[s.phase]}{#if isPrayer(s.phase) && flight.isPrayed(s.phase)}<span class="done" title={t().prayed}>✓</span>{/if}
            {#if s.uncertain && !first}<small>{t().mayNot}</small>{/if}</span>
          <span class="when num">{#if first}<span class="soft">{t().atTakeoff}</span>{:else}{clock(s.start)}{#if wide}<small>{clock(s.startRange[0])}–{clock(s.startRange[1])}</small>{/if}{/if}</span>
        </button>
      </li>
    {/each}
  </ol>
</section>

<style>
  .head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px 12px; }
  .zones { display: flex; gap: 2px; padding: 3px; border-radius: 10px; background: var(--ink); }
  .zones button { min-height: 34px; padding: 0 10px; border: 0; border-radius: 8px; background: none; font-size: 0.8125rem; color: var(--soft); }
  .zones button[aria-pressed='true'] { background: var(--raised); color: var(--text); }
  .strip { position: relative; }
  .sky { display: flex; height: 34px; border-radius: 9px; overflow: hidden; }
  .sky i { flex-basis: 0; }
  input { position: absolute; inset: -5px 0 auto; width: 100%; height: 44px; margin: 0; background: none; appearance: none; cursor: ew-resize; touch-action: pan-y; }
  input::-webkit-slider-thumb { appearance: none; width: 8px; height: 46px; border-radius: 4px; background: #fff; border: 2px solid var(--ink); }
  input::-moz-range-thumb { width: 6px; height: 44px; border-radius: 4px; background: #fff; border: 2px solid var(--ink); }
  .ends { display: flex; justify-content: space-between; align-items: center; min-height: 44px; }
  ol { display: grid; margin: -8px -10px -8px; }
  li button { width: 100%; min-height: 48px; display: grid; grid-template-columns: 76px 1fr auto; gap: 10px; align-items: center; padding: 6px 10px; border: 0; border-radius: 10px; background: none; text-align: left; }
  li button:hover { background: var(--raised); }
  li.now button { background: var(--raised); }
  li i { justify-self: end; height: 10px; border-radius: 5px; }
  .name { font-weight: 600; }
  .done { margin-left: 8px; color: var(--qibla); }
  small { display: block; font-weight: 400; font-size: 0.8125rem; color: var(--soft); }
  .when { text-align: right; }
</style>
