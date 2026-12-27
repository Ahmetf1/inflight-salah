<script lang="ts">
  import { findAirports, sureAirport, type Airport } from '../flight/airports'
  import { city, t } from '../text/index.svelte'

  // `right`: the field stands on the right, so its wider list has to grow to the left.
  let { label, value = $bindable(), right = false }: { label: string; value: Airport | null; right?: boolean } = $props()
  const id = $props.id()
  let query = $state('')
  let open = $state(false)
  let active = $state(0)
  const results = $derived(open ? findAirports(query) : [])
  // Typed text is not needed once an airport is chosen, here or from a flight number.
  $effect(() => {
    if (value) query = ''
  })
  const unpicked = $derived(!open && !value && query.trim().length > 0)
  const name = (a: Airport) => `${city(a)} (${a.iata})`

  function choose(a: Airport) {
    value = a
    open = false
  }
  /** Leaving the field picks an airport only when there is no doubt about which one is meant. */
  function leave() {
    if (open && !value) {
      const sure = sureAirport(query)
      if (sure) choose(sure)
    }
    open = false
  }
  function key(e: KeyboardEvent) {
    if (!open || !results.length) return
    if (e.key === 'ArrowDown') active = (active + 1) % results.length
    else if (e.key === 'ArrowUp') active = (active + results.length - 1) % results.length
    else if (e.key === 'Enter') choose(results[active])
    else if (e.key === 'Escape') open = false
    else return
    e.preventDefault()
  }
</script>

<div class="field wrap">
  <label class="label" for={id}>{label}</label>
  <input
    {id} role="combobox" aria-expanded={open && results.length > 0} aria-controls="{id}-list" aria-autocomplete="list"
    aria-activedescendant={open && results.length ? `${id}-${active}` : undefined}
    autocomplete="off" autocapitalize="off" spellcheck="false" placeholder={t().airportHint}
    value={open || !value ? query : name(value)}
    onfocus={(e) => { if (value) query = ''; else open = query !== ''; e.currentTarget.select() }}
    oninput={(e) => { query = e.currentTarget.value; open = true; active = 0; value = null }}
    onblur={leave}
    aria-invalid={unpicked} aria-describedby={unpicked ? `${id}-hint` : undefined}
    onkeydown={key}
  />
  {#if open && query.trim().length > 1}
    <ul id="{id}-list" class={{ right }} role="listbox" aria-label={label}>
      {#each results as a, i (a.iata)}
        <!-- svelte-ignore a11y_click_events_have_key_events: the input above handles the keys -->
        <li id="{id}-{i}" role="option" aria-selected={i === active} onmousedown={(e) => e.preventDefault()} onclick={() => choose(a)}>
          <b>{a.iata}</b><span>{city(a)}<small>{a.name}, {a.country}</small></span>
        </li>
      {:else}
        <li class="soft">{t().noAirport}</li>
      {/each}
    </ul>
  {/if}
  {#if unpicked}<p class="hint small" id="{id}-hint">{t().pickAirport}</p>{/if}
</div>

<style>
  .wrap { position: relative; }
  ul { position: absolute; z-index: 20; top: calc(100% + 4px); left: 0; min-width: max(100%, min(280px, 82vw)); padding: 4px; border: 1px solid var(--line); border-radius: 12px; background: var(--raised); box-shadow: 0 16px 40px #0009; }
  ul.right { left: auto; right: 0; }
  li { display: grid; grid-template-columns: 2.75rem 1fr; gap: 8px; align-items: baseline; padding: 9px 10px; border-radius: 8px; cursor: pointer; }
  li.soft { display: block; cursor: default; }
  li[aria-selected='true'], li:not(.soft):hover { background: #2a3454; }
  .hint { color: var(--alert); }
  small { display: block; color: var(--soft); font-size: 0.8125rem; }
</style>
