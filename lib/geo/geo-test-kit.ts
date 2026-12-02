import assert from 'node:assert/strict'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'
import type { ListQueryConfig } from '../../components/shared/scaffolds/list-query'
import { facetsOf, keep, PLACE_ROWS, wireFacets, type PlaceRow } from './geo-fixtures'
import { GEO_FILTER_SPECS, readGeoFacets, UNAVAILABLE_FACETS, type GeoFacets } from './geo-model'

/**
 * A place filter bar on a screen of its own, in a fake browser: the real bar, the real list query that keeps the three filters in the address (a stand-in router that records every address
 * written), and a "server" that filters twelve fixture rows by the request and counts the options the way the real one does (lib/geo/geo-fixtures.ts). Test support only: no tests of its own.
 * Import from inside the test (it needs the fake DOM).
 */

export const cleanup = disposeAll

export async function openBar(search = '', options: { rows?: PlaceRow[]; facets?: 'real' | 'unavailable' | 'none'; onClearToo?: boolean } = {}) {
  const k = await kit()
  const router = await routerHarness(search, '/crm/leads')
  const { React } = k
  const { useListQuery } = await import('../../components/shared/scaffolds/use-list-query')
  const { useGeoListFilter } = await import('../../components/domain/geo/use-geo-list-filter')
  const { GeoFilterBar } = await import('../../components/domain/geo/geo-filter-bar')

  const rows = options.rows ?? PLACE_ROWS
  const requests: Array<Record<string, string>> = []
  const config: ListQueryConfig = { filters: { ...GEO_FILTER_SPECS } }

  function Screen() {
    const list = useListQuery(config)
    const geo = useGeoListFilter(list)
    React.useEffect(() => { requests.push(geo.request) }, [geo.request])
    const kept = keep(rows, geo.filter)
    const facets: GeoFacets | null = options.facets === 'unavailable' ? UNAVAILABLE_FACETS : options.facets === 'none' ? null : readGeoFacets(wireFacets(facetsOf(rows, geo.filter)))
    return k.h('div', null,
      k.h(GeoFilterBar, { value: geo.filter, facets, onChange: geo.set, onClear: options.onClearToo ? geo.clear : undefined }),
      k.h('ul', { 'data-rows': true }, kept.map((row) => k.h('li', { key: row.id, 'data-row': row.id }, `row ${row.id}`))),
    )
  }
  await k.render(router.wrap(k.h(Screen)))
  await k.tick(20)

  const trigger = (name: string) => k.one(`[role="combobox"][aria-label^="${name}"]`)
  /** What a select shows as its choice. */
  const shown = (name: string) => trigger(name)?.textContent?.trim() ?? null
  const listOf = (name: string) => k.all('[role="listbox"]').filter((el) => el.getAttribute('aria-label')?.startsWith(name)).pop() ?? null
  /** The words of every option a select offers, read by opening it and closing it again. */
  const optionsOf = async (name: string) => {
    const el = trigger(name)
    assert.ok(el, `the ${name} select is drawn`)
    await k.click(el)
    await k.tick(30)
    const list = listOf(name)
    assert.ok(list, `the list of ${name} is open`)
    const words = Array.from(list.querySelectorAll('[role="option"]')).map((o) => o.textContent?.trim() ?? '')
    await k.press('Escape', el)
    await k.tick(200)
    return words
  }
  /** Opens a select and chooses an option by its words. The shared Select commits on pointer down. */
  const pick = async (name: string, optionText: string) => {
    const el = trigger(name)
    assert.ok(el, `the ${name} select is drawn`)
    await k.click(el)
    await k.tick(30)
    const list = listOf(name)
    assert.ok(list, `the list of ${name} is open`)
    const option = Array.from(list.querySelectorAll('[role="option"]')).find((o) => o.textContent?.trim() === optionText) as HTMLElement | undefined
    assert.ok(option, `${optionText} is among the choices of ${name}: ${Array.from(list.querySelectorAll('[role="option"]')).map((o) => o.textContent?.trim()).join(' | ')}`)
    await k.act(async () => { option.dispatchEvent(new k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
    await k.tick(200)
  }
  const ids = () => k.all('[data-row]').map((el) => Number(el.getAttribute('data-row')))
  const last = () => requests[requests.length - 1]
  const button = (label: string) => k.all('button').find((b) => b.textContent?.trim() === label) ?? null

  return { k, router, requests, last, trigger, shown, optionsOf, pick, ids, button, bar: () => k.one('[data-geo-filters]') }
}

/**
 * Opens one of the place bar's selects on a screen and chooses an option by its words (the shared Select commits on pointer down). Used by the tests of every screen that draws the bar.
 */
export async function pickPlace(k: Awaited<ReturnType<typeof kit>>, name: string, optionText: string): Promise<void> {
  const el = k.one(`[role="combobox"][aria-label^="${name}"]`)
  assert.ok(el, `the ${name} select is drawn`)
  await k.click(el)
  await k.tick(30)
  const list = k.all('[role="listbox"]').filter((l) => l.getAttribute('aria-label')?.startsWith(name)).pop()
  assert.ok(list, `the list of ${name} is open`)
  const option = Array.from(list.querySelectorAll('[role="option"]')).find((o) => o.textContent?.trim() === optionText) as HTMLElement | undefined
  assert.ok(option, `${optionText} is among the choices of ${name}: ${Array.from(list.querySelectorAll('[role="option"]')).map((o) => o.textContent?.trim()).join(' | ')}`)
  await k.act(async () => { option.dispatchEvent(new k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
  await k.tick(250)
}

/** What a select of the bar shows as its choice, or null when the bar (or the select) is not drawn. */
export function shownPlace(k: Awaited<ReturnType<typeof kit>>, name: string): string | null {
  return k.one(`[role="combobox"][aria-label^="${name}"]`)?.textContent?.trim() ?? null
}
