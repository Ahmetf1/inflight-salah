<script lang="ts">
  import { findAirports, type Airport } from '../flight/airports'
  import { city, t } from '../text/index.svelte'

  let { label, value = $bindable() }: { label: string; value: Airport | null } = $props()
  const id = $props.id()
  let query = $state('')
  let open = $state(false)
  let active = $state(0)
  const results = $derived(open ? findAirports(query) : [])
  const name = (a: Airport) => `${city(a)} (${a.iata})`

  function choose(a: Airport) {
    value = a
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
    onfocus={(e) => { query = ''; e.currentTarget.select() }}
    oninput={(e) => { query = e.currentTarget.value; open = true; active = 0; value = null }}
    onblur={() => { if (open && results.length && query.trim().length === 3) choose(results[0]); open = false }}
    onkeydown={key}
  />
  {#if open && query.trim().length > 1}
    <ul id="{id}-list" role="listbox" aria-label={label}>
      {#each results as a, i (a.iata)}
        <li id="{id}-{i}" role="option" aria-selected={i === active} onpointerdown={(e) => { e.preventDefault(); choose(a) }}>
          <b>{a.iata}</b><span>{city(a)}<small>{a.name}, {a.country}</small></span>
        </li>
      {:else}
        <li class="soft">{t().noAirport}</li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .wrap { position: relative; }
  ul { position: absolute; z-index: 20; top: calc(100% + 4px); left: 0; right: 0; min-width: min(280px, 82vw); padding: 4px; border: 1px solid var(--line); border-radius: 12px; background: var(--raised); box-shadow: 0 16px 40px #0009; }
  li { display: grid; grid-template-columns: 2.75rem 1fr; gap: 8px; align-items: baseline; padding: 9px 10px; border-radius: 8px; cursor: pointer; }
  li.soft { display: block; cursor: default; }
  li[aria-selected='true'], li:not(.soft):hover { background: #2a3454; }
  small { display: block; color: var(--soft); font-size: 0.8125rem; }
</style>
