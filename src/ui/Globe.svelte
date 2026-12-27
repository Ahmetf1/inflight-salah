<script lang="ts">
  import { onMount } from 'svelte'
  import { MAKKAH } from '../engine/geo'
  import { qiblaFrom } from '../engine/qibla'
  import { flight } from '../flight/store.svelte'
  import type { createGlobe, View } from '../globe/globe'
  import { t } from '../text/index.svelte'

  let canvas: HTMLCanvasElement
  let globe = $state.raw<ReturnType<typeof createGlobe>>()
  let failed = $state(false)
  let view = $state<View>('globe')
  let zones = $state(false)

  onMount(() => {
    let gone = false
    import('../globe/globe')
      .then((m) => { if (!gone) globe = m.createGlobe(canvas, import.meta.env.BASE_URL) })
      .catch(() => (failed = true))
    return () => {
      gone = true
      globe?.destroy()
    }
  })

  $effect(() => {
    const { path, segments, at, place, track } = flight
    if (!globe) return
    if (path && place) {
      const hidden = qiblaFrom(place, track, flight.error, flight.gpsLive).hidden
      globe.update({ path, segments, utc: at, place, track, zones, view, showQibla: !hidden })
    } else globe.update({ path: null, segments: [], utc: flight.now, place: MAKKAH, track: 0, zones: false, view: 'globe', showQibla: false })
  })
</script>

<div class="globe">
  <canvas bind:this={canvas} aria-hidden="true" class={{ off: failed }}></canvas>
  {#if failed}<p class="soft">{t().noGlobe}</p>
  {:else if flight.path}
    <div class="tools">
      <div class="views" role="group">
        <button aria-pressed={view === 'globe'} onclick={() => (view = 'globe')}>{t().viewGlobe}</button>
        <button aria-pressed={view === 'behind'} onclick={() => (view = 'behind')}>{t().viewBehind}</button>
      </div>
      <button class="solo" aria-pressed={zones} onclick={() => (zones = !zones)}>{t().zones}</button>
    </div>
  {/if}
</div>

<style>
  .globe { position: relative; width: 100%; height: 100%; display: grid; place-items: center; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: pan-y; cursor: grab; }
  canvas:active { cursor: grabbing; }
  .off { display: none; }
  p { max-width: 24ch; text-align: center; }
  .tools { position: absolute; left: 16px; right: 16px; bottom: 14px; display: flex; justify-content: center; gap: 8px; pointer-events: none; }
  .tools > * { pointer-events: auto; border-radius: 11px; background: #131828d9; }
  .views { display: flex; gap: 2px; padding: 3px; }
  button { min-height: 38px; padding: 0 12px; border: 0; border-radius: 8px; background: none; font-size: 0.875rem; color: var(--soft); }
  .solo { min-height: 44px; }
  button:hover { color: var(--text); }
  button[aria-pressed='true'] { background: var(--raised); color: var(--text); font-weight: 600; }
  .solo[aria-pressed='true'] { background: #323e66; }
</style>
