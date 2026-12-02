import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import type { OpportunityListResponse, OpportunityQuery } from '../../services/signals/opportunities'
import { facetsOf, filterOfParams, keep, PLACE_ROWS, wireFacets, type PlaceRow } from '../geo/geo-fixtures'
import { opportunity, opportunityList } from './opportunity-fixtures'
import { captureDownloads, disposeAll, openScreen } from './screen-harness'

/**
 * The place filter on the Market Signals feed: the real screen, the real list, a fake feed that filters thirteen signals by the request and counts the options the way the real server does.
 * The feed already narrows by the generation scope (the Region selector at the top: India by default); these tests prove the bar is ADDED to it, not instead of it.
 */

const SIGNALS = PLACE_ROWS.map((row) => opportunity({ id: row.id, company_name: `Company ${row.id}`, title: `Signal ${row.id}`, state_id: row.state_id, city_id: row.city_id, country_code: 'IN', place: row.state_id ? `Place of ${row.id}` : null }))

function feed(options: { facets?: 'real' | 'unavailable' | 'none'; rows?: PlaceRow[] } = {}) {
  const asked: OpportunityQuery[] = []
  const list = async (q: OpportunityQuery): Promise<OpportunityListResponse> => {
    asked.push(q)
    const filter = filterOfParams(q.geo ?? {})
    const kept = keep(options.rows ?? PLACE_ROWS, filter)
    const rows = SIGNALS.filter((s) => kept.some((r) => r.id === s.id))
    const answer = opportunityList(rows, { meta: { page: 1, per_page: 5, total: rows.length, last_page: 1 } })
    if (options.facets === 'none') return answer
    return { ...answer, geo_facets: options.facets === 'unavailable' ? { available: false, zones: [], states: [], cities: [], cities_truncated: false, selected: [] } : wireFacets(facetsOf(options.rows ?? PLACE_ROWS, filter)) }
  }
  return { asked, list, last: () => asked[asked.length - 1] }
}

describe('Market Signals feed: the place filter bar', () => {
  afterEach(disposeAll)

  it('draws Region, State and City above the list when the server can filter by place, and asks for the options with the very first page', async () => {
    const f = feed()
    const s = await openScreen({ search: 'product=all', list: f.list })
    const group = s.k.one('[role="group"][aria-label="Filter by region, state and city"]')
    assert.ok(group, 'the bar is drawn')
    assert.deepEqual(['Region', 'State', 'City'].map((name) => group.querySelector(`[role="combobox"][aria-label^="${name}"]`)?.textContent?.trim()), ['All regions', 'All states', 'All cities'])
    assert.deepEqual(f.asked[0].geo, { geo_facets: '1' })
    assert.equal(f.asked[0].scopeFilter, true, 'and the feed is still filtered by the generation scope')
    assert.deepEqual(f.asked[0].regions, [{ country: 'India' }], 'India, the screen\'s own default')
  })

  it('choosing a state with the bar sends zone/state/city exactly, keeps the generation scope, writes the address and narrows the rows', async () => {
    const f = feed()
    const s = await openScreen({ search: 'product=all', list: f.list })
    const pick = async (name: string, word: string) => {
      const el = s.k.one(`[role="combobox"][aria-label^="${name}"]`)!
      await s.k.click(el)
      await s.k.tick(30)
      const list = s.k.all('[role="listbox"]').filter((l) => l.getAttribute('aria-label')?.startsWith(name)).pop()!
      const option = Array.from(list.querySelectorAll('[role="option"]')).find((o) => o.textContent?.trim() === word) as HTMLElement
      assert.ok(option, `${word} is offered`)
      await s.k.act(async () => { option.dispatchEvent(new s.k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
      await s.k.tick(250)
    }
    await pick('State', 'Gujarat (5)')
    assert.deepEqual(f.last().geo, { state: '1', geo_facets: '1' })
    assert.deepEqual(f.last().regions, [{ country: 'India' }], 'the generation scope is still sent')
    assert.equal(f.last().scopeFilter, true)
    assert.match(s.router.lastSearch(), /(^|&)state=1(&|$)/)
    assert.equal((s.k.one('[role="combobox"][aria-label^="City"]') as HTMLButtonElement).disabled, false, 'City is on under a chosen state')
    await pick('City', 'Ahmedabad (2)')
    assert.deepEqual(f.last().geo, { state: '1', city: '11', geo_facets: '1' })
    assert.match(s.router.lastSearch(), /(^|&)city=11(&|$)/)
    await pick('Region', 'South (2)')
    assert.deepEqual(f.last().geo, { zone: 'south', geo_facets: '1' }, 'another region took the state and the city with it')
  })

  it('a link that carries a place opens on it: the bar shows it and the first request asks for it', async () => {
    const f = feed()
    const s = await openScreen({ search: 'product=all&zone=west&state=1', list: f.list })
    assert.deepEqual(f.asked[0].geo, { zone: 'west', state: '1', geo_facets: '1' })
    assert.equal(s.k.one('[role="combobox"][aria-label^="State"]')?.textContent?.trim(), 'Gujarat (5)')
    assert.deepEqual(s.router.written, [], 'opening the link wrote nothing')
  })

  it('draws NO bar when the server says it cannot filter by place yet, and none when it sends no place options at all (an older server)', async () => {
    for (const facets of ['unavailable', 'none'] as const) {
      const f = feed({ facets })
      const s = await openScreen({ search: 'product=all', list: f.list })
      assert.equal(s.k.all('[data-geo-filters]').length, 0, `no bar for ${facets}`)
      assert.ok(s.k.bodyText().includes('Search by company or summary') || s.k.all('input').length > 0, 'the rest of the screen is as it was')
      await disposeAll()
    }
  })

  it('Clear filters (offered when nothing matches) clears the place as well as the search', async () => {
    const f = feed()
    const s = await openScreen({ search: 'product=all&state=99', list: f.list })
    assert.ok(s.k.bodyText().includes('No signals match these filters'), 'a place with no signals is an empty answer')
    assert.deepEqual(f.last().geo, { state: '99', geo_facets: '1' })
    await s.k.click(s.k.withText('Clear filters')!)
    await s.k.tick(40)
    assert.equal(s.router.lastSearch(), 'product=all', 'the place is gone from the address; the product stays')
    assert.deepEqual(f.last().geo, { geo_facets: '1' })
  })

  it('the export asks for the same place, without the options', async () => {
    const f = feed()
    const s = await openScreen({ search: 'product=all&state=1', list: f.list })
    const files = captureDownloads(s.k)
    const before = f.asked.length
    try {
      await s.k.click(s.k.withText('Export CSV')!)
      await s.k.tick(60)
    } finally { files.restore() }
    const exported = f.asked.slice(before)
    assert.ok(exported.length >= 1, 'the export read the list')
    for (const q of exported) assert.deepEqual(q.geo, { state: '1' }, 'the same place, and no geo_facets on an export page')
  })

  it('Generate Signals does not take the place filter: the run is limited by the Region selector at the top only', async () => {
    const f = feed()
    const s = await openScreen({ search: 'product=scholarclone&state=1&zone=west', list: f.list })
    await s.k.tick(40)
    const button = s.generate()
    assert.ok(button, 'there is a Generate Signals button')
    await s.k.click(button)
    await s.k.tick(60)
    assert.equal(s.runCalls.runResearch.length, 1)
    assert.deepEqual(s.runCalls.runResearch[0][3], [{ country: 'India' }], 'the regions of the run are the selector\'s: no state, no zone from the filter')
    assert.doesNotMatch(JSON.stringify(s.runCalls.runResearch[0]), /"zone"|geo_facets/)
  })
})
