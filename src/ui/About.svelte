<script lang="ts">
  import north from '../engine/data/diyanet-north.json'
  import { MIN } from '../engine/sun'
  import { flight } from '../flight/store.svelte'
  import { lang, span, t } from '../text/index.svelte'
  import { sources } from '../text/religious'
  import { backupImage } from './image'

  const R = $derived(t().relig)
  let asking = $state(false)
  let status = $state('')
  const s = $derived(flight.saved)

  async function saveImage() {
    const blob = await backupImage()
    if (!blob) return
    const file = new File([blob], `salah-${s!.from}-${s!.to}.png`, { type: 'image/png' })
    // Phones offer "Save image" from the share sheet. Elsewhere, download it.
    if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ files: [file] }).catch(() => {})
      return
    }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file.name })
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  }
  async function refresh() {
    status = ''
    status = (await flight.refresh()) ? t().refreshed : t().refreshFailed
  }
</script>

{#if s}
  <section class="card">
    <div class="small soft">
      <p>{s.route.kind === 'track' ? t().routeTrack(s.route.flown ?? '') : t().routeDirect}</p>
      <p>{t().savedAgo(span(Math.max(MIN, flight.now - s.savedAt)))}</p>
      {#if status}<p role="status">{status}</p>{/if}
    </div>
    <div class="row">
      <button class="btn" onclick={saveImage}>{t().image}</button>
      {#if !s.fix && flight.now < flight.path!.start}<button class="btn" onclick={refresh}>{t().refresh}</button>{/if}
      {#if asking}
        <span>{t().confirmRemove}</span>
        <button class="btn" onclick={() => flight.remove()}>{t().yes}</button>
        <button class="btn" onclick={() => (asking = false)}>{t().no}</button>
      {:else}<button class="btn" onclick={() => (asking = true)}>{t().remove}</button>{/if}
    </div>
  </section>
{/if}

<details class="about">
  <summary>{t().about}</summary>
  <div>
    <p>{R.disclaimer}</p>
    <p>{t().aboutTimes} {R.ownEstimate}</p>
    <ul>{#each sources as x}<li><a href={x.url} target="_blank" rel="noreferrer">{x[lang.code]}</a></li>{/each}</ul>
    <p class="small soft">{t().credits} ({north.year})</p>
  </div>
</details>

<style>
  .about { padding: 0 18px 28px; }
  summary { min-height: 44px; display: flex; align-items: center; font-weight: 600; cursor: pointer; }
  .about div { display: grid; gap: 12px; padding-top: 4px; font-size: 0.9375rem; color: #d5dbee; max-width: 62ch; }
  ul { display: grid; gap: 8px; }
</style>
