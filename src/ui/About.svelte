<script lang="ts">
  import { MIN } from '../engine/sun'
  import { flight } from '../flight/store.svelte'
  import { lang, span, t } from '../text/index.svelte'
  import { sources } from '../text/religious'
  import { count } from './count'
  import { backupImage } from './image'

  const R = $derived(t().relig)
  let asking = $state(false)
  let status = $state<'refreshed' | 'refreshFailed' | null>(null)
  const s = $derived(flight.saved)

  async function saveImage() {
    const blob = await backupImage()
    if (!blob) return
    count('backup-image-saved')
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
    status = null
    status = (await flight.refresh()) ? 'refreshed' : 'refreshFailed'
  }
</script>

{#if s}
  <section class="card">
    <div class="small soft">
      <p>{s.route.kind === 'track' ? (s.route.sameFlight ? t().routeTrack : t().routeOther)(s.route.flown ?? '') : s.route.unchecked ? t().routeUnchecked : t().routeDirect}</p>
      <p>{t().savedAgo(span(Math.max(MIN, flight.now - s.savedAt)))}</p>
      {#if status}<p role="status">{t()[status]}</p>{/if}
    </div>
    <div class="row">
      <button class="btn" onclick={saveImage}>{t().image}</button>
      {#if !s.fix && flight.now < flight.path!.start}<button class="btn" onclick={refresh}>{t().refresh}</button>{/if}
      {#if asking}
        <span>{t().confirmRemove}</span>
        <button class="btn" onclick={() => { asking = false; status = null; flight.remove() }}>{t().yes}</button>
        <button class="btn" onclick={() => (asking = false)}>{t().no}</button>
      {:else}<button class="btn" onclick={() => (asking = true)}>{t().remove}</button>{/if}
    </div>
  </section>
{/if}

<details class="about">
  <summary>{t().about}</summary>
  <div>
    <p>{R.disclaimer}</p>
    <p>{t().aboutTimes} {R.ownEstimate} {R.ownAsr}</p>
    <ul>{#each sources as x}<li><a href={x.url} target="_blank" rel="noreferrer">{x[lang.code]}</a></li>{/each}</ul>
    <p class="small soft">{t().credits} {t().trackCredit} <a href="https://adsb.lol" target="_blank" rel="noreferrer">adsb.lol</a>, <a href="http://opendatacommons.org/licenses/odbl/1.0/" target="_blank" rel="noreferrer">Open Database License</a>. <a href="{import.meta.env.BASE_URL}licences.txt" target="_blank">{t().licences}</a>.</p>
    <p class="small soft">{t().counted}</p>
  </div>
</details>

<style>
  .about { padding: 0 18px 28px; }
  summary { min-height: 44px; display: flex; align-items: center; font-weight: 600; cursor: pointer; }
  .about div { display: grid; gap: 12px; padding-top: 4px; font-size: 0.9375rem; color: #d5dbee; max-width: 62ch; }
  ul { display: grid; gap: 8px; }
</style>
