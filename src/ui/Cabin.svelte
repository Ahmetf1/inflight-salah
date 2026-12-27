<script lang="ts">
  import { clockHour, qiblaFrom, sunFrom } from '../engine/qibla'
  import { flight } from '../flight/store.svelte'
  import { t } from '../text/index.svelte'
  import { planeShape } from './colors'

  const q = $derived(qiblaFrom(flight.place!, flight.track, flight.error, flight.gpsLive))
  const sun = $derived(sunFrom(flight.place!, flight.track, flight.at))
  const words = (deg: number) => t().dir[Math.round((((deg % 360) + 360) % 360) / 45) % 8]
  const at = (deg: number, r: number) => [Math.sin((deg * Math.PI) / 180) * r, -Math.cos((deg * Math.PI) / 180) * r]
  const wedge = $derived.by(() => {
    const [a, b] = [at(q.relative - q.spread, 88), at(q.relative + q.spread, 88)]
    return `M0 0L${a}A88 88 0 0 1 ${b}Z`
  })
  const tip = $derived(at(q.relative, 80))
  const gone = $derived(q.near ? t().qiblaHidden : t().qiblaUnsure)
</script>

<section class="card">
  <h2>{t().qibla}</h2>
  <div class="split">
    <svg viewBox="-100 -100 200 200" role="img" aria-label={q.hidden ? gone : `${t().qibla}: ${words(q.relative)}`}>
      <circle r="96" class="ring" />
      {#each { length: 12 } as _, i}{const [x1, y1] = $derived(at(i * 30, 96))}{const [x2, y2] = $derived(at(i * 30, i % 3 ? 91 : 87))}<path d="M{x1} {y1}L{x2} {y2}" class="mark" />{/each}
      <path class="plane" d={planeShape} />
      {#if !q.hidden}
        <path d={wedge} class="wedge" />
        <path d="M0 0L{tip}" class="arrow" />
        <circle cx={tip[0]} cy={tip[1]} r="5" class="tip" />
      {/if}
      <circle r="5" class="you" />
      {#if sun}{const [x, y] = $derived(at(sun.relative, 88))}<circle cx={x} cy={y} r="6.5" class="sun" />{/if}
    </svg>
    <div class="words">
      {#if q.hidden}<p>{gone}</p>
      {:else}
        <p class="big">{words(q.relative)}</p>
        <p>{t().oClock(clockHour(q.relative))}</p>
        <p class="soft small">{t().qiblaFrom}. {t().give(q.spread)}.</p>
      {/if}
      {#if sun && !(flight.live && flight.overdue)}<p class="soft small">{t().sunAt(words(sun.relative))}</p>{/if}
    </div>
  </div>
</section>

<style>
  .split { display: grid; grid-template-columns: minmax(130px, 46%) 1fr; gap: 18px; align-items: center; }
  svg { width: 100%; }
  .ring { fill: var(--ink); stroke: var(--line); }
  .mark { stroke: #55618a; }
  .plane { fill: #2b3556; stroke: #4b5886; }
  .wedge { fill: var(--qibla); opacity: 0.24; }
  .arrow { stroke: var(--qibla); stroke-width: 3.5; stroke-linecap: round; }
  .tip { fill: var(--qibla); }
  .you { fill: #fff; }
  .sun { fill: #ffd35c; stroke: var(--ink); stroke-width: 2; }
  .words { display: grid; gap: 6px; }
  .big { font-size: 1.375rem; line-height: 1.2; font-weight: 680; color: var(--qibla); }
  .big::first-letter { text-transform: uppercase; }
</style>
