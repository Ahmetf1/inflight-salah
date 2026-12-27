<script lang="ts">
  import { sunFrom } from '../engine/qibla'
  import { MIN, sunHighest } from '../engine/sun'
  import { isPrayer, segmentAt } from '../engine/timeline'
  import { phaseAt } from '../engine/times'
  import { flight } from '../flight/store.svelte'
  import { city, segmentName, span, t } from '../text/index.svelte'
  import { clock } from './clock.svelte'
  import { phaseColor } from './colors'

  const path = $derived(flight.path!)
  const now = $derived(segmentAt(flight.segments, flight.at))
  const next = $derived(flight.segments.find((s) => s.start > flight.at && isPrayer(s.phase)))
  const waiting = $derived(flight.live && flight.now < path.start)
  // Past the expected landing the plane's position is unknown, so show the destination's own time.
  const there = $derived(flight.live && flight.overdue ? phaseAt(flight.now, ...flight.to!.at) : null)
  const prayed = $derived(now ? flight.isPrayed(now) : false)
  const here = $derived(phaseAt(flight.at, ...flight.place!))
  const sunUp = $derived(!!sunFrom(flight.place!, 0, flight.at))
  const highest = $derived(sunHighest(flight.at, flight.place![0]))
  // From cruising height the horizon lies about 3.5 degrees lower, so a sun that stays below that is never seen.
  const sunNeverSeen = $derived(highest < -5)
  const ours = $derived(flight.place![0] < 0 && ['fajr', 'maghrib', 'isha'].includes(here.phase))
  const estimate = $derived.by(() => {
    if (here.phase === 'forenoon' || (here.phase === 'sunset' && sunUp)) return ''
    if (here.estimated) return ours && here.phase !== 'maghrib' ? R.ownEstimate : R.estimated
    if (here.endEstimated && (here.phase === 'maghrib' || here.phase === 'isha')) return ours ? R.ownEstimate : R.endEstimated(t().phase[here.phase])
    return ''
  })
  const maghribSoon = $derived(next?.phase === 'maghrib' && next.startRange[1] - flight.at <= 10 * MIN)
  // The first moment from now on at which this time may be over, if the plane is a little off its route.
  const first = $derived(now?.breaks.find(([, back]) => back > flight.at)?.[0] ?? null)
  // While planning, a small difference is only noise.
  const early = $derived(first && now && (!waiting || now.end - first >= 30 * MIN) ? first : null)
  const lasts = $derived(!!now && now.end >= path.landing)
  // This time began during the flight, but a plane that is a little off its route may not have reached it yet.
  const doubt = $derived(!!now?.late && now.late - flight.at >= 10 * MIN)
  const latest = $derived(doubt && Number.isFinite(now!.late) ? clock(now!.late!) : '')
  // Likewise, the prayer before this time may still be in.
  const still = $derived(now?.still && now.still - flight.at >= 10 * MIN ? clock(now.still) : '')
  // Once the next prayer may have begun, "has not begun" and "no prayer time is in" say too much. The line with its range is enough.
  const open = $derived((!!next && next.startRange[0] <= flight.at) || (!still && !!first && first <= flight.at))
  const R = $derived(t().relig)
</script>

{#if there}
  <section class="card" style:--tone={phaseColor[there.phase]} aria-live="polite">
    <p class="soft top">{t().landed}</p>
    <h2>{segmentName(there)}<small>{t().nowIn(city(flight.to!))}</small></h2>
    {#if !flight.over}<p>{t().stillFlying}</p>{/if}
  </section>
{:else if now}
  <section class="card" style:--tone={phaseColor[now.phase]} aria-live="polite">
    <p class="soft top">
      {#if waiting}{t().beforeTakeoff(span(path.start - flight.now))}
      {:else if flight.live}{t().landIn(span(path.landing - flight.at))}
      {:else}{t().showing}: <span class="num">{clock(flight.at)}</span>. {t().landIn(span(path.landing - flight.at))}{/if}
    </p>

    <div class="head">
      <h2>{segmentName(now)}{#if waiting}<small>{t().atTakeoff}</small>{/if}</h2>
      {#if isPrayer(now.phase) && !waiting}
        <button class="btn tick" aria-pressed={prayed} onclick={() => flight.togglePrayed(now)}>{prayed ? `✓ ${t().prayed}` : t().markPrayed}</button>
      {/if}
    </div>

    <div class="body">
      {#if waiting}{''}
      {:else if now.phase === 'sunset'}<p>{still ? R.asrMayHaveEnded(still) : R.asrEnded} {sunUp ? R.sunMayBeUp : highest < -0.9 ? R.noSunToday : still ? '' : R.sunHasSet} {maghribSoon ? R.maghribSoon : open ? '' : R.maghribNotYet}</p>
      {:else if isPrayer(now.phase)}<p>{doubt ? R.mayHaveBegun(now.both, latest) : now.both ? R.begunBoth : R.begun}</p>
      {:else if still || !open}<p>{still ? R.fajrMayHaveEnded(still) : R.none}</p>{/if}
      {#if isPrayer(now.phase)}
        <p class="end">
          {#if lasts && early && early <= flight.at && !waiting}{t().mayHaveEndedOr}
          {:else}
            {#if lasts}{t().lastsToLanding}
            {:else if waiting}{t().endsAfter(span(now.end - flight.at))}
            {:else}{t().endsIn(span(now.end - flight.at))}{/if}{#if early}<span class="soft">, {waiting ? t().mayEndAfter(span(early - flight.at)) : early <= flight.at ? t().mayHaveEnded : (lasts ? t().mayEnd : t().endsEarly)(span(early - flight.at))}</span>{/if}
          {/if}
        </p>
      {/if}
    </div>

    {#if (now.phase === 'maghrib' || now.phase === 'sunset') && !sunNeverSeen}<p class="note">{R.maghribNote}</p>{/if}
    {#if now.nth > 0 && isPrayer(now.phase)}<p class="note">{R.returned}</p>{/if}
    {#if estimate}<p class="note">{estimate} {R.whyEstimated}</p>{/if}

    <div class="next">
      {#if next}
        <i style:background={phaseColor[next.phase]}></i>
        <p>
          <span class="soft">{t().next}:</span> <b>{segmentName(next)}</b> {(waiting ? t().beginsAfter : t().beginsIn)(span(next.start - flight.at), next.both)}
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
