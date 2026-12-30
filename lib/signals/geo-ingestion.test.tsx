import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { absent, says } from '../agent/assertions'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit as factsKit } from '../facts/screen-kit'
import { facetsOf, filterOfParams, PLACE_ROWS, wireFacets } from '../geo/geo-fixtures'
import { pickPlace, shownPlace } from '../geo/geo-test-kit'
import { portfolioProducts } from './opportunity-fixtures'

/**
 * The place filter on the Ingestion Engine's "Page or document" list (the items read): the real view, the real service client, only the network and the products replaced. A fake server holds
 * thirteen items, one per fixture place, filters them by the request and counts the options. A source with signals in two places is listed under both, so no total is taken from the options.
 */

const SOURCES = PLACE_ROWS.map((row) => ({
  id: row.id, type: 'url' as const, name: `Source ${row.id}`, url: `https://example.com/${row.id}`, page_title: `Page ${row.id}`, mime: null, size_bytes: null, status: 'ready' as const, error_message: null,
  char_count: 10, truncated: false, retrieved_at: null, created_at: null, last_analyzed_at: null, processing_status: 'completed', processing_label: 'Done', processing_message: null, can_retry: false,
  findings_count: 1, latest_analysis: null, product_key: 'scholarclone', place: row.state_id ? `Place ${row.state_id}` : null, places: row.state_id ? [`Place ${row.state_id}`] : [], state_id: row.state_id, city_id: row.city_id,
}))

async function open(mode: 'real' | 'unavailable' | 'absent' = 'real') {
  const asked: URLSearchParams[] = []
  const screen = await factsKit({
    pathname: '/ingestion',
    respond: (call) => {
      if (call.path.endsWith('/signals/ingestion/sources') && call.method === 'GET') {
        asked.push(call.query)
        const filter = filterOfParams(call.query)
        const kept = PLACE_ROWS.filter((r) => (filter.state.length === 0 || filter.state.includes(String(r.state_id))) && (filter.zone.length === 0 || filter.zone.includes(r.state_id === 1 || r.state_id === 2 ? 'west' : 'x')))
        const rows = SOURCES.filter((s) => kept.some((r) => r.id === s.id))
        const geo = mode === 'absent' ? {} : { geo_facets: mode === 'unavailable' ? { available: false, zones: [], states: [], cities: [], cities_truncated: false, selected: [] } : wireFacets(facetsOf(PLACE_ROWS, filter)) }
        return { status: 1, data: rows, ...geo }
      }
      const detail = new RegExp('/signals/ingestion/sources/(\\d+)$').exec(call.path)
      if (detail && call.method === 'GET') return { status: 1, data: { ...SOURCES.find((x) => x.id === Number(detail[1]))!, analyses: [], findings: [], linked_opportunities: [], identified_entities: [], discovered_news: [], extracted_summary: null } }
      // Since 5 Dec the Ingestion Engine opens on Connectors, whose "Signals received" list reads `counts` of every status: a valid empty page keeps this test about the place filter on the items read.
      if (call.path.includes('/signals/ingestion/received/') && call.method === 'GET') {
        return { status: 1, data: { items: [], page: 1, per_page: 20, total: 0, counts: { imported: 0, duplicate: 0, rejected: 0, needs_review: 0 }, truncated: false, note: null } }
      }
      return undefined
    },
  })
  const { portfolioService } = await import('../../services/portfolio/portfolio-service')
  Object.assign(portfolioService, { getProducts: async () => portfolioProducts() })
  const { IngestionEngineView } = await import('../../components/domain/signals/ingestion-engine-view')
  await screen.mount(screen.k.h(IngestionEngineView), 80)
  await screen.k.click(screen.k.withText('Page or document', 'button') ?? screen.k.all('[role="tab"]').find((t) => t.textContent?.includes('Page or document'))!)
  await screen.k.tick(60)
  const strip = () => screen.k.all('button').filter((b) => /^Page \d+/.test(b.textContent?.trim() ?? '')).length
  return { ...screen, asked, last: () => asked[asked.length - 1], strip }
}

describe('Ingestion Engine: the place filter on the items read', () => {
  afterEach(async () => { await disposeAll() })

  it('draws Region, State and City above the items, asks for the options with the list, and shows each item\'s place beside its name', async () => {
    const s = await open()
    assert.ok(s.asked.length >= 1, 'the sources were asked for')
    assert.equal(s.last().get('geo_facets'), '1')
    assert.deepEqual(['Region', 'State', 'City'].map((name) => shownPlace(s.k, name)), ['All regions', 'All states', 'All cities'])
    assert.equal(s.strip(), 13)
    says(s.k.bodyText(), 'Place 1')
  })

  it('choosing a state asks the server again with exactly that place and narrows the items; All states brings every item back', async () => {
    const s = await open()
    await pickPlace(s.k, 'State', 'Karnataka (2)')
    assert.equal(s.last().get('state'), '3')
    assert.equal(s.last().get('geo_facets'), '1')
    assert.equal(s.strip(), 2)
    await pickPlace(s.k, 'State', 'All states')
    assert.equal(s.last().has('state'), false)
    assert.equal(s.strip(), 13)
  })

  it('draws no bar when the server cannot filter by place, and none against a server that sends no place options', async () => {
    for (const mode of ['unavailable', 'absent'] as const) {
      const s = await open(mode)
      absent(s.k.one('[data-geo-filters]'), `no bar for ${mode}`)
      assert.equal(s.strip(), 13, 'the items are listed as they always were')
      await disposeAll()
    }
  })
})
