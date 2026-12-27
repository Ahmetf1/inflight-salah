<script lang="ts">
  import { onMount } from 'svelte'
  import { MIN } from '../engine/sun'
  import { flight } from '../flight/store.svelte'
  import { city, lang, switchLanguage, t } from '../text/index.svelte'
  import About from './About.svelte'
  import Cabin from './Cabin.svelte'
  import { countVisit } from './count'
  import Globe from './Globe.svelte'
  import NowCard from './NowCard.svelte'
  import { offline, prepareOffline } from './offline.svelte'
  import Position from './Position.svelte'
  import Setup from './Setup.svelte'
  import Takeoff from './Takeoff.svelte'
  import Timeline from './Timeline.svelte'

  onMount(() => {
    void prepareOffline()
    void flight.refresh()
    countVisit(lang.code)
  })
  $effect(() => {
    document.documentElement.lang = lang.code
    document.title = t().title
  })
  // The take-off question leads until it is answered, from an hour before departure.
  const canAsk = $derived(!!flight.saved && flight.now > flight.saved.planned - 60 * MIN)
  // A corrected position says more than the take-off time.
  const askFirst = $derived(canAsk && !flight.saved?.takeoff && !flight.fix)
  const status = $derived({ ready: t().ready, preparing: t().preparing, notReady: t().notReady, unsupported: t().unsupported }[offline.status])
</script>

<div class={['page', { has: !!flight.saved }]}>
  <div class="stage"><Globe /></div>
  <main>
    <div class="bar">
      <span class="beta">Beta</span>
      <p class={['small status', { ok: offline.status === 'ready' }]} role="status">{status}</p>
      <button class="link small" lang={lang.code === 'tr' ? 'en' : 'tr'} onclick={switchLanguage}>{t().language}</button>
    </div>
    {#if flight.saved && flight.path}
      <h1>{city(flight.from!)} <span aria-hidden="true">→</span> {city(flight.to!)}</h1>
      {#if askFirst}<Takeoff />{/if}
      <NowCard />
      {#if !flight.over}<Cabin />{/if}
      <Timeline />
      {#if canAsk && !askFirst}<Takeoff />{/if}
      <Position />
    {:else}
      <Setup />
    {/if}
    <About />
  </main>
</div>

<style>
  .page { min-height: 100svh; }
  .stage { height: 38svh; min-height: 240px; }
  .has .stage { height: 46svh; }
  main { display: grid; gap: 14px; align-content: start; max-width: 560px; margin: 0 auto; padding: 4px max(14px, env(safe-area-inset-right)) calc(20px + env(safe-area-inset-bottom)) max(14px, env(safe-area-inset-left)); }
  main > :global(*) { min-width: 0; }
  .bar { display: flex; align-items: center; gap: 12px; }
  .bar .link { flex: none; }
  .beta { flex: none; padding: 2px 9px; border: 1px solid var(--soft); border-radius: 99px; font-size: 0.8125rem; font-weight: 650; }
  .status { flex: 1; color: var(--alert); }
  .status.ok { color: var(--qibla); }
  h1 { font-size: 1.5rem; line-height: 1.2; font-weight: 680; letter-spacing: -0.01em; }
  h1 span { color: var(--soft); }
  @media (min-width: 960px) {
    .page { display: grid; grid-template-columns: minmax(0, 1fr) 480px; }
    .stage, .has .stage { position: sticky; top: 0; height: 100svh; }
    main { width: 100%; padding: 18px 26px 26px 6px; }
  }
</style>
