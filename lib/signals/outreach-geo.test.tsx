import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { absent, says } from '../agent/assertions'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, server, type Call } from '../outreach/screen-kit'
import type { OutreachCompany, OutreachListQuery, OutreachListResponse, OutreachPerson } from '../../services/signals/outreach-types'
import { facetsOf, filterOfParams, keep, wireFacets, type PlaceRow } from '../geo/geo-fixtures'
import { companiesAnswer, peopleAnswer } from './outreach-fake-service'
import { cleanup, outreachKit } from './outreach-screen-kit'

/**
 * The place filter (Region, State, City) on the three Outreach views. The fixture companies sit at:
 *   Riverdale Public School (1)  Gujarat, Ahmedabad     Sunrise Academy (2)  Maharashtra, Mumbai     Greenfield Traders (3)  Gujarat, Surat
 * The stand-in server filters by the request's `zone`/`state`/`city` and counts the options the way the real one does (fixture places: lib/geo/geo-fixtures.ts). Without `geo_facets` in the answer the
 * older single Region select stays: the first describe proves it, so an older server shows the tab exactly as it was.
 */

const PLACE_OF_COMPANY: Record<number, PlaceRow> = {
  1: { id: 1, state_id: 1, city_id: 11 },
  2: { id: 2, state_id: 2, city_id: 21 },
  3: { id: 3, state_id: 1, city_id: 12 },
}

const geoOf = (q: OutreachListQuery) => filterOfParams({ zone: q.zone, state: q.state, city: q.city })
const withoutGeo = (q: OutreachListQuery): OutreachListQuery => ({ ...q, zone: undefined, state: undefined, city: undefined })

/** A list answer with the place filter applied and `geo_facets` counted over the rows that pass every other filter. */
function placed<T extends { id: number; company_id?: number }>(answer: OutreachListResponse<T>, q: OutreachListQuery, placeOf: (row: T) => PlaceRow, mode: 'real' | 'unavailable' = 'real'): OutreachListResponse<T> {
  const filter = geoOf(q)
  const rows = answer.data
  const kept = rows.filter((row) => keep([placeOf(row)], filter).length === 1)
  const geo = mode === 'unavailable'
    ? { available: false, zones: [], states: [], cities: [], cities_truncated: false, selected: [] }
    : wireFacets(facetsOf(rows.map(placeOf), filter))
  return { ...answer, data: kept, meta: { ...answer.meta, total: kept.length }, geo_facets: geo }
}

let places: Record<number, PlaceRow> = PLACE_OF_COMPANY
const companyPlace = (c: OutreachCompany): PlaceRow => places[c.id] ?? { id: c.id, state_id: null, city_id: null }
const personPlace = (p: OutreachPerson): PlaceRow => places[p.company_id] ?? { id: p.id, state_id: null, city_id: null }

async function openCompanies(options: { search?: string; mode?: 'real' | 'unavailable' | 'absent'; places?: Record<number, PlaceRow> } = {}) {
  places = options.places ?? PLACE_OF_COMPANY
  const s = await outreachKit({
    search: options.search ?? '',
    overrides: {
      companies: async (q) => (options.mode === 'absent' ? companiesAnswer(q) : placed(companiesAnswer(withoutGeo(q)), q, companyPlace, options.mode === 'unavailable' ? 'unavailable' : 'real')),
      people: async (q) => (options.mode === 'absent' ? peopleAnswer(q) : placed(peopleAnswer(withoutGeo(q)), q, personPlace, options.mode === 'unavailable' ? 'unavailable' : 'real')),
    },
  })
  const { OutreachCompanies } = await import('../../components/domain/signals/outreach/outreach-companies')
  await s.mount(s.k.h(OutreachCompanies, { service: s.service, messageDeps: s.messageDeps }))
  const ids = () => s.k.all('tbody tr[data-company]').map((row) => Number(row.getAttribute('data-company')))
  const last = () => s.calls.companies[s.calls.companies.length - 1]
  const geoParams = (q: OutreachListQuery) => Object.fromEntries((['zone', 'state', 'city', 'geo_facets'] as const).filter((key) => q[key] !== undefined).map((key) => [key, q[key]]))
  return { ...s, ids, last, geoParams }
}

describe('Outreach Companies: the place filter', () => {
  afterEach(cleanup)

  it('draws Product, Sub-product and ICP, then Region, State and City from the server\'s place options, and NOT the older text Region select', async () => {
    const s = await openCompanies()
    assert.deepEqual(['Product', 'Sub-product', 'ICP'].map((name) => s.shown(name)), ['All products', 'All sub-products', 'All ICPs'])
    const old = s.k.one('[data-outreach-filters]')!
    absent(old.querySelector('[role="combobox"][aria-label="Region"]'), 'the older Region select is not drawn beside the place bar')
    assert.equal(old.querySelectorAll('[role="combobox"]').length, 3)
    const bar = s.k.one('[data-geo-filters]')
    assert.ok(bar, 'the place bar is drawn')
    assert.deepEqual(['Region', 'State', 'City'].map((name) => bar.querySelector(`[role="combobox"][aria-label^="${name}"]`)?.textContent?.trim()), ['All regions', 'All states', 'All cities'])
    assert.deepEqual(s.geoParams(s.last()), { geo_facets: '1' }, 'the very first request asks for the options and names no place')
    assert.deepEqual(s.ids(), [1, 2, 3])
  })

  it('lists the places the companies hold, each with the rows it picks', async () => {
    const s = await openCompanies()
    assert.deepEqual(await s.optionsOf('State'), ['All states', 'Gujarat (2)', 'Maharashtra (1)'])
    assert.deepEqual(await s.optionsOf('Region'), ['All regions', 'West (3)'])
  })

  it('choosing a state narrows the companies, is sent as `state`, is written in the address, and turns City on with that state\'s cities', async () => {
    const s = await openCompanies()
    await s.pick('State', 'Gujarat (2)')
    assert.deepEqual(s.ids(), [1, 3])
    assert.deepEqual(s.geoParams(s.last()), { state: '1', geo_facets: '1' })
    assert.equal(s.router.lastSearch(), 'state=1')
    assert.equal((s.k.one('[role="combobox"][aria-label^="City"]') as HTMLButtonElement).disabled, false)
    assert.deepEqual(await s.optionsOf('City'), ['All cities', 'Ahmedabad (1)', 'Surat (1)'])
    await s.pick('City', 'Surat (1)')
    assert.deepEqual(s.ids(), [3])
    assert.deepEqual(s.geoParams(s.last()), { state: '1', city: '12', geo_facets: '1' })
    assert.match(s.router.lastSearch(), /(^|&)city=12(&|$)/)
    assert.ok(s.button('Clear filters'), 'Clear filters appears with a place chosen')
  })

  it('CASCADE: a new region takes the state and the city with it; the place goes in one address write', async () => {
    const s = await openCompanies({ search: 'state=1&city=11' })
    assert.deepEqual(s.geoParams(s.last()), { state: '1', city: '11', geo_facets: '1' })
    await s.pick('Region', 'West (3)')
    assert.deepEqual(s.geoParams(s.last()), { zone: 'west', geo_facets: '1' })
    assert.equal(s.router.lastSearch(), 'zone=west')
  })

  it('combines with the other filters (they are ANDed), and Clear filters clears the place with them', async () => {
    const s = await openCompanies()
    await s.pick('State', 'Gujarat (2)')
    await s.pick('ICP', 'B2B: Private organisations (1)')
    assert.deepEqual(s.ids(), [1], 'Gujarat and B2B')
    assert.deepEqual({ ...s.geoParams(s.last()), icp: s.last().icp }, { state: '1', geo_facets: '1', icp: 'b2b' })
    await s.press(s.button('Clear filters'))
    assert.equal(s.router.lastSearch(), '')
    assert.deepEqual(s.geoParams(s.last()), { geo_facets: '1' })
    assert.deepEqual(s.ids(), [1, 2, 3])
  })

  it('opens on a link that carries a place, and a changed place goes back to page one', async () => {
    const s = await openCompanies({ search: 'state=2' })
    assert.deepEqual(s.ids(), [2])
    assert.equal(s.shown('State'), 'Maharashtra (1)')
    assert.equal(s.last().page, 1)
  })

  it('NONE: with a company that has no place, Not recorded is offered with its count, is sent as "none", and leaves City off', async () => {
    const s = await openCompanies({ places: { 1: PLACE_OF_COMPANY[1], 2: PLACE_OF_COMPANY[2] } })
    assert.deepEqual(await s.optionsOf('State'), ['All states', 'Gujarat (1)', 'Maharashtra (1)', 'Not recorded (1)'])
    await s.pick('State', 'Not recorded (1)')
    assert.deepEqual(s.ids(), [3], 'the company with no place')
    assert.deepEqual(s.geoParams(s.last()), { state: 'none', geo_facets: '1' })
    assert.equal(s.router.lastSearch(), 'state=none')
    assert.equal((s.k.one('[role="combobox"][aria-label^="City"]') as HTMLButtonElement).disabled, true)
  })

  it('uses the older text Region select, unchanged, when the server sends NO place options (an older server)', async () => {
    const s = await openCompanies({ mode: 'absent' })
    assert.deepEqual(['Product', 'Sub-product', 'ICP', 'Region'].map((name) => s.shown(name)), ['All products', 'All sub-products', 'All ICPs', 'All regions'])
    absent(s.k.one('[data-geo-filters]'), 'no place bar')
    assert.equal(s.k.one('[data-outreach-filters]')!.querySelectorAll('[role="combobox"]').length, 4)
  })

  it('uses the older text Region select too when the server says the place data is not set up (available: false)', async () => {
    const s = await openCompanies({ mode: 'unavailable' })
    assert.equal(s.shown('Region'), 'All regions')
    absent(s.k.one('[data-geo-filters]'), 'no place bar')
    assert.equal(s.k.one('[data-outreach-filters]')!.querySelectorAll('[role="combobox"]').length, 4)
  })
})

describe('Outreach All people: the place filter', () => {
  afterEach(cleanup)

  async function openPeople(search = '') {
    const s = await outreachKit({
      search: `view=people${search ? `&${search}` : ''}`,
      overrides: { people: async (q) => placed(peopleAnswer(withoutGeo(q)), q, personPlace), companies: async (q) => placed(companiesAnswer(withoutGeo(q)), q, companyPlace) },
    })
    const { OutreachPeople } = await import('../../components/domain/signals/outreach/outreach-people')
    await s.mount(s.k.h(OutreachPeople, { service: s.service, messageDeps: s.messageDeps }))
    const last = () => s.calls.people[s.calls.people.length - 1]
    return { ...s, last }
  }

  it('draws the place bar, asks for the options, and a chosen state is sent with the people request and kept in the address', async () => {
    const s = await openPeople()
    assert.ok(s.k.one('[data-geo-filters]'), 'the bar is drawn')
    assert.equal(s.last().geo_facets, '1')
    await s.pick('State', 'Gujarat (3)')
    assert.equal(s.last().state, '1')
    assert.match(s.router.lastSearch(), /(^|&)state=1(&|$)/)
    assert.match(s.router.lastSearch(), /view=people/, 'the open view stays in the address')
  })
})

describe('Outreach Messages: the place filter', () => {
  afterEach(async () => { await disposeAll() })

  const wire = wireFacets(facetsOf([{ id: 1, state_id: 1, city_id: 11 }, { id: 2, state_id: 2, city_id: 21 }, { id: 3, state_id: null, city_id: null }], { zone: [], state: [], city: [] }))
  const answer = (call: Call, inner: Record<string, unknown> = { geo_facets: wire }) => ({ status: 1, data: { items: [], counts: {}, ...inner }, __query: call.query.toString() })

  async function openMessages(respond: (call: Call) => unknown, search = '') {
    const base = server()
    const screen = await screenKit({ respond: (call) => (call.method === 'GET' && call.path.endsWith('/gtm/outreach') ? respond(call) : base(call)), search })
    const { MessagesPanel } = await import('../../components/domain/signals/outreach/messages-panel')
    await screen.mount(screen.k.h(MessagesPanel, {}), 80)
    const queueCalls = () => screen.calls.filter((c) => c.method === 'GET' && c.path.endsWith('/gtm/outreach'))
    const pick = async (name: string, optionText: string) => {
      await screen.k.click(screen.k.one(`[role="combobox"][aria-label^="${name}"]`)!)
      await screen.k.tick(30)
      const list = screen.k.all('[role="listbox"]').filter((el) => el.getAttribute('aria-label')?.startsWith(name)).pop()!
      const option = Array.from(list.querySelectorAll('[role="option"]')).find((o) => o.textContent?.trim() === optionText) as HTMLElement
      assert.ok(option, `${optionText} is offered`)
      await screen.k.act(async () => { option.dispatchEvent(new screen.k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
      await screen.k.tick(250)
    }
    return { ...screen, queueCalls, last: () => queueCalls()[queueCalls().length - 1], pick }
  }

  it('reads the place options from `data.geo_facets` (the queue\'s answer holds its rows in `data`), draws the bar, and asks for them', async () => {
    const s = await openMessages((call) => answer(call))
    const bar = s.k.one('[data-geo-filters]')
    assert.ok(bar, 'the bar is drawn from data.geo_facets')
    assert.equal(s.last().query.get('geo_facets'), '1')
    assert.equal(s.k.one('[data-outreach-filters]')!.querySelectorAll('[role="combobox"]').length, 3, 'the text Region select is not drawn beside it')
  })

  it('a chosen state is sent with the queue request and kept in the address, with the other parameters', async () => {
    const s = await openMessages((call) => answer(call), 'section=queue')
    await s.pick('State', 'Gujarat (1)')
    assert.equal(s.last().query.get('state'), '1')
    assert.equal(s.last().query.get('geo_facets'), '1')
    assert.match(s.router.lastSearch(), /(^|&)state=1(&|$)/)
  })

  it('draws no place bar, and keeps the older Region select, when the queue sends no place options', async () => {
    const s = await openMessages((call) => answer(call, {}))
    absent(s.k.one('[data-geo-filters]'), 'no place bar')
    says(s.k.bodyText(), 'All regions')
    assert.equal(s.k.one('[data-outreach-filters]')!.querySelectorAll('[role="combobox"]').length, 4)
  })

  it('draws no place bar when the queue says the place data is not set up', async () => {
    const s = await openMessages((call) => answer(call, { geo_facets: { available: false, zones: [], states: [], cities: [], cities_truncated: false, selected: [] } }))
    absent(s.k.one('[data-geo-filters]'), 'no place bar')
    assert.equal(s.k.one('[data-outreach-filters]')!.querySelectorAll('[role="combobox"]').length, 4)
  })
})
