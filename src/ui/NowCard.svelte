<script lang="ts">
  import { MIN } from '../engine/sun'
  import { isPrayer, segmentAt } from '../engine/timeline'
  import { flight } from '../flight/store.svelte'
  import { span, t } from '../text/index.svelte'
  import { clock } from './clock.svelte'
  import { phaseColor } from './colors'

  const path = $derived(flight.path!)
  const now = $derived(segmentAt(flight.segments, flight.at))
  const next = $derived(flight.segments.find((s) => s.start > flight.at && isPrayer(s.phase)))
  const waiting = $derived(flight.live && flight.now < path.start)
  const landed = $derived(flight.live && flight.now > path.landing)
  const prayed = $derived(now && isPrayer(now.phase) ? flight.isPrayed(now.phase) : false)
  // Only call the end early when it makes a real difference.
  const early = $derived(now && now.end < path.landing && now.end - now.endRange[0] >= 10 * MIN && now.endRange[0] > flight.at ? now.endRange[0] : null)
  const R = $derived(t().relig)
</script>

{#if now}
  <section class="card" style:--tone={phaseColor[now.phase]} aria-live="polite">
    <p class="soft top">
      {#if landed}{t().landed}
      {:else if waiting}{t().beforeTakeoff(span(path.start - flight.now))}
      {:else if flight.live}{t().landIn(span(path.landing - flight.at))}
      {:else}{t().showing}: <span class="num">{clock(flight.at)}</span>. {t().landIn(span(path.landing - flight.at))}{/if}
    </p>

    <div class="head">
      <h2>{t().phase[now.phase]}{#if waiting}<small>{t().atTakeoff}</small>{/if}</h2>
      {#if isPrayer(now.phase) && !waiting}
        {const prayer = $derived(now.phase)}
        <button class="btn tick" aria-pressed={prayed} onclick={() => flight.togglePrayed(prayer)}>{prayed ? `✓ ${t().prayed}` : t().markPrayed}</button>
      {/if}
    </div>

    <div class="body">
      {#if waiting}{''}
      {:else if now.phase === 'sunset'}<p>{R.asrEnded} {R.sunHasSet}</p>
      {:else if isPrayer(now.phase)}<p>{R.begun}</p>
      {:else}<p>{R.none}</p>{/if}
      {#if isPrayer(now.phase)}
        <p class="end">
          {#if now.end >= path.landing}{t().lastsToLanding}
          {:else if waiting}{t().endsAfter(span(now.end - flight.at))}
          {:else}{t().endsIn(span(now.end - flight.at))}{#if early}<span class="soft">, {t().endsEarly(span(early - flight.at))}</span>{/if}{/if}
        </p>
      {/if}
    </div>

    {#if now.phase === 'maghrib' || now.phase === 'sunset'}<p class="note">{R.maghribNote}</p>{/if}
    {#if now.nth > 0 && isPrayer(now.phase)}<p class="note">{R.returned}</p>{/if}
    {#if now.estimated && isPrayer(now.phase)}<p class="note">{R.estimated}</p>{/if}

    <div class="next">
      {#if next}
        <i style:background={phaseColor[next.phase]}></i>
        <p>
          <span class="soft">{t().next}:</span> <b>{t().phase[next.phase]}</b> {waiting ? t().beginsAfter(span(next.start - flight.at)) : t().beginsIn(span(next.start - flight.at))}
          {#if next.startRange[1] - next.startRange[0] >= 10 * MIN}<span class="soft num">({t().between(clock(next.startRange[0]), clock(next.startRange[1]))})</span>
          {:else}<span class="soft num">({clock(next.start)})</span>{/if}
          {#if next.uncertain}<span class="soft">{t().mayNot}</span>{/if}
        </p>
      {:else}<p class="soft">{t().nothingMore}</p>{/if}
    </div>
  </section>
{/if}

<style>
  .card { gap: 12px; background: linear-gradient(170deg, color-mix(in srgb, var(--tone) 20%, var(--panel)), var(--panel) 62%); }
  .head { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
  h2 { font-size: clamp(2.75rem, 12vw, 3.5rem); line-height: 1; font-weight: 720; letter-spacing: -0.03em; }
  h2 small { font-size: 1rem; font-weight: 500; letter-spacing: 0; margin-left: 10px; color: var(--soft); }
  .tick[aria-pressed='true'] { background: var(--tone); border-color: var(--tone); color: var(--ink); }
  .end { font-size: 1.1875rem; font-weight: 600; }
  .end .soft { font-weight: 400; font-size: 1rem; }
  .note { font-size: 0.9375rem; color: #d5dbee; padding: 10px 12px; border-radius: 10px; background: #0b0e1866; }
  .next { display: flex; gap: 10px; align-items: baseline; padding-top: 12px; border-top: 1px solid var(--line); }
  .next i { flex: none; width: 10px; height: 10px; border-radius: 50%; }
</style>
