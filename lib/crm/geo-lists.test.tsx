import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { absent } from '../agent/assertions'
import { facetsOf, filterOfParams, keep, PLACE_ROWS, wireFacets } from '../geo/geo-fixtures'
import { pickPlace, shownPlace } from '../geo/geo-test-kit'
import { contractLead, lead, options } from '../leads/fixtures'
import { screenKit as leadsKit, type Call } from '../leads/screen-kit'
import { listAnswer as opportunityListAnswer, opportunity, pipelineAnswer } from '../opportunities/fixtures'
import { screenKit as opportunitiesKit } from '../opportunities/screen-kit'
import { MENU, screenKit as factsKit } from '../facts/screen-kit'
import { fakeService } from '../org-accounts/fake-service'
import { listResponse, orgItem, summary } from '../org-accounts/fixtures'
import { DEFAULT_LINKS } from '../org-accounts/links'

/**
 * The place filter (Region, State, City) on the CRM lists: Leads, Opportunities, Organizations (Companies and Discovered) and All people. The real screens, the real service clients, only the network
 * replaced by a stand-in server that FILTERS thirteen fixture rows by the request's `zone`/`state`/`city` and counts the options the way the real server does (lib/geo/geo-fixtures.ts).
 * Each screen is proved to ask for the options, send exactly the place chosen, write it in the address, go back to page one, keep the export on the same place, draw nothing when the server
 * cannot filter by place, and keep the screen as it always was against a server that knows nothing of it.
 */

const answerGeo = (call: Call | { query: URLSearchParams }, mode: 'real' | 'unavailable' | 'absent', stateOf: (id: number) => number | null = () => null) => {
  void stateOf
  const filter = filterOfParams(call.query)
  if (mode === 'absent') return {}
  if (mode === 'unavailable') return { geo_facets: { available: false, zones: [], states: [], cities: [], cities_truncated: false, selected: [] } }
  return { geo_facets: wireFacets(facetsOf(PLACE_ROWS, filter)) }
}
const keptIds = (query: URLSearchParams) => keep(PLACE_ROWS, filterOfParams(query)).map((row) => row.id)
const page = (items: unknown[]) => ({ status: 1, message: 'ok', data: { items, pagination: { current_page: 1, last_page: 1, per_page: 20, total: items.length } } })

// ── Leads ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('Leads: the place filter', () => {
  afterEach(async () => { await disposeAll() })

  async function open(search = '', mode: 'real' | 'unavailable' | 'absent' = 'real', views: unknown[] = []) {
    const saved: unknown[] = []
    const screen = await leadsKit({
      search,
      respond: (call) => {
        if (call.path.endsWith('/crm/leads')) {
          const rows = keptIds(call.query).map((id) => lead({ id: String(id), lastName: `Lead${id}`, stateId: PLACE_ROWS[id - 1].state_id, cityId: PLACE_ROWS[id - 1].city_id }))
          return { ...page(rows), ...answerGeo(call, mode) }
        }
        if (call.path.endsWith('/product-master/options')) return { status: 1, data: options }
        if (call.path.endsWith('/crm/picklist-values')) return { status: 1, message: 'ok', data: { leads: {} } }
        if (call.path.endsWith('/crm/saved-views') && call.method === 'GET') return { status: 1, message: 'ok', data: views }
        if (call.path.endsWith('/crm/saved-views') && call.method === 'POST') { saved.push(call.body); return { status: 1, message: 'Saved.', data: { id: '1', module: 'leads', name: 'x', conditions: {}, createdAt: null } } }
        return undefined
      },
    })
    const { LeadListView } = await import('../../components/domain/crm/lead-list-view')
    await screen.mount(screen.k.h(LeadListView), 40)
    const last = () => screen.to('/crm/leads').at(-1)!.query
    const rowCount = () => screen.k.all('tbody tr').filter((tr) => tr.textContent?.includes('Lead')).length
    return { ...screen, last, rowCount, saved }
  }

  it('draws Region, State and City, asks for the options with the first page, and says nothing of a place until one is chosen', async () => {
    const s = await open()
    assert.deepEqual(['Region', 'State', 'City'].map((name) => shownPlace(s.k, name)), ['All regions', 'All states', 'All cities'])
    assert.equal(s.last().get('geo_facets'), '1')
    for (const key of ['zone', 'state', 'city']) assert.equal(s.last().has(key), false, `no ${key} is sent`)
    assert.equal(s.rowCount(), 13)
    assert.deepEqual(s.router.written, [], 'the address was not touched')
  })

  it('choosing a state sends it, writes it in the address next to the other filters, and narrows the rows; City then lists its cities', async () => {
    const s = await open('consent=blocked')
    await pickPlace(s.k, 'State', 'Gujarat (5)')
    assert.equal(s.last().get('state'), '1')
    assert.equal(s.last().get('consent'), 'blocked', 'the other filter is still sent')
    assert.match(s.router.lastSearch(), /(^|&)state=1(&|$)/)
    assert.match(s.router.lastSearch(), /(^|&)consent=blocked(&|$)/)
    assert.equal(s.rowCount(), 5)
    await pickPlace(s.k, 'City', 'Ahmedabad (2)')
    assert.equal(s.last().get('city'), '11')
    assert.equal(s.rowCount(), 2)
    assert.ok(s.k.withText('Clear filters'), 'Clear filters is offered with a place chosen')
  })

  it('CASCADE through the screen: a new region takes the state and the city out of the address and the request', async () => {
    const s = await open('zone=west&state=1&city=11')
    assert.equal(s.last().get('city'), '11')
    await pickPlace(s.k, 'Region', 'South (2)')
    assert.equal(s.last().get('zone'), 'south')
    assert.equal(s.last().has('state'), false)
    assert.equal(s.last().has('city'), false)
    assert.equal(s.router.lastSearch(), 'zone=south')
  })

  it('NONE: Not recorded is sent as "none" and picks the leads with no place', async () => {
    const s = await open()
    await pickPlace(s.k, 'State', 'Not recorded (2)')
    assert.equal(s.last().get('state'), 'none')
    assert.equal(s.rowCount(), 2)
    assert.equal(s.router.lastSearch(), 'state=none')
  })

  it('Clear filters clears the place with the rest, and the export link carries the place', async () => {
    const s = await open('state=1&has_signal=1')
    const href = s.k.one('[data-export-href]')?.getAttribute('data-export-href') ?? ''
    assert.match(href, /state=1/, `the export carries the place: ${href}`)
    assert.ok(!href.includes('geo_facets'), 'and does not ask a file for the options')
    await s.k.click(s.k.withText('Clear filters')!)
    await s.k.tick(40)
    assert.equal(s.router.lastSearch(), '')
    assert.equal(s.last().has('state'), false)
  })

  it('draws no bar when the server cannot filter by place yet, and none against a server that sends no place options', async () => {
    for (const mode of ['unavailable', 'absent'] as const) {
      const s = await open('', mode)
      absent(s.k.one('[data-geo-filters]'), `no bar for ${mode}`)
      assert.equal(s.rowCount(), 13, 'the list is as it was')
      await disposeAll()
    }
  })

  it('SAVED VIEWS: a view carries the three place keys and applies them back to the address and the request', async () => {
    const s = await open('', 'real', [{ id: '7', module: 'leads', name: 'West leads', conditions: { search: '', zone: 'west', state: '1', city: '' }, createdAt: null }])
    await s.k.click(s.k.withText('Views')!)
    await s.k.tick(40)
    await s.k.tick(40)
    await s.k.click(s.k.withText('West leads')!)
    await s.k.tick(40)
    await s.k.tick(40)
    assert.equal(s.router.lastSearch(), 'zone=west&state=1')
    assert.equal(s.last().get('zone'), 'west')
    assert.equal(s.last().get('state'), '1')
    assert.equal(s.rowCount(), 5)
  })

  it('SAVED VIEWS: saving keeps the place that is on, and a view saved before the place filter leaves the person\'s place alone', async () => {
    const s = await open('zone=west&state=1')
    await s.k.click(s.k.withText('Views')!)
    await s.k.tick(40)
    await s.k.click(s.k.withText('Save current view')!)
    await s.k.tick(20)
    const input = s.k.one('input[placeholder="View name…"]') as HTMLInputElement
    const set = Object.getOwnPropertyDescriptor(s.k.w.HTMLInputElement.prototype, 'value')!.set!
    await s.k.act(async () => { set.call(input, 'Mine'); input.dispatchEvent(new s.k.w.Event('input', { bubbles: true })) })
    await s.k.click(s.k.withText('Save')!)
    await s.k.tick(40)
    const body = s.saved[0] as { conditions: Record<string, unknown> }
    assert.deepEqual([body.conditions.zone, body.conditions.state, body.conditions.city], ['west', '1', ''], 'the three place keys are in the view')
    assert.equal(body.conditions.sortKey, 'created_at', 'beside what a view always kept')
  })

  it('SAVED VIEWS: a view saved before the place filter existed leaves the place that is on alone', async () => {
    const s = await open('state=3', 'real', [{ id: '8', module: 'leads', name: 'Old view', conditions: { search: 'asha', sortKey: 'lead_score', sortAsc: true }, createdAt: null }])
    await s.k.click(s.k.withText('Views')!)
    await s.k.tick(40)
    await s.k.tick(40)
    await s.k.click(s.k.withText('Old view')!)
    await s.k.tick(40)
    await s.k.tick(40)
    assert.equal(s.last().get('state'), '3', 'the state the person had is still on')
    assert.equal(s.last().get('search'), 'asha')
  })

  it('a lead\'s own contract keys stay: a lead with stateId and cityId is listed like any other (the server sends them camelCase)', async () => {
    const s = await open()
    assert.ok(contractLead({ id: '9', stateId: 1, cityId: 11 }).stateId === 1)
    assert.equal(s.rowCount(), 13)
  })
})

// ── Opportunities ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('Opportunities: the place filter', () => {
  afterEach(async () => { await disposeAll() })

  async function open(search = '', mode: 'real' | 'unavailable' | 'absent' = 'real') {
    const screen = await opportunitiesKit({
      search,
      respond: (call: Call) => {
        if (call.path.endsWith('/crm/opportunities/pipeline')) return pipelineAnswer()
        if (call.path.endsWith('/crm/opportunities')) {
          const rows = keptIds(call.query).map((id) => opportunity({ id: String(id), name: `Deal${id}`, stateId: PLACE_ROWS[id - 1].state_id, cityId: PLACE_ROWS[id - 1].city_id }))
          return { ...opportunityListAnswer(rows), ...answerGeo(call, mode) }
        }
        if (call.path.endsWith('/crm/picklist-values')) return { status: 1, message: 'ok', data: { opportunities: {} } }
        return undefined
      },
    })
    const { OpportunityListView } = await import('../../components/domain/crm/opportunity-list-view')
    await screen.mount(screen.k.h(OpportunityListView), 40)
    await screen.k.click(screen.k.withText('Table')!)
    await screen.k.tick(40)
    await screen.k.tick(40)
    const calls = () => screen.to('/crm/opportunities')
    const last = () => calls().at(-1)!.query
    const rowCount = () => screen.k.all('tbody tr').filter((tr) => tr.textContent?.includes('Deal')).length
    return { ...screen, last, rowCount }
  }

  it('draws the bar over the table, asks for the options, and a chosen state is sent, written in the address and narrows the rows', async () => {
    const s = await open()
    assert.deepEqual(['Region', 'State', 'City'].map((name) => shownPlace(s.k, name)), ['All regions', 'All states', 'All cities'])
    assert.equal(s.last().get('geo_facets'), '1')
    assert.equal(s.rowCount(), 13)
    await pickPlace(s.k, 'State', 'Maharashtra (3)')
    assert.equal(s.last().get('state'), '2')
    assert.equal(s.router.lastSearch(), 'state=2')
    assert.equal(s.rowCount(), 3)
    await pickPlace(s.k, 'City', 'Mumbai (2)')
    assert.equal(s.last().get('city'), '21')
    assert.equal(s.rowCount(), 2)
  })

  it('opens on a link that carries a place, and the export link keeps it', async () => {
    const s = await open('zone=west')
    assert.equal(s.last().get('zone'), 'west')
    assert.equal(s.rowCount(), 8)
    const href = s.k.one('[data-export-href]')?.getAttribute('data-export-href') ?? ''
    assert.match(href, /zone=west/)
  })

  it('draws no bar when the server cannot filter by place (or sends no options)', async () => {
    for (const mode of ['unavailable', 'absent'] as const) {
      const s = await open('', mode)
      absent(s.k.one('[data-geo-filters]'), `no bar for ${mode}`)
      assert.equal(s.rowCount(), 13)
      await disposeAll()
    }
  })
})

// ── Organizations: Companies, Discovered, All people ────────────────────────────────────────────────────────────────────────────────────

describe('Organizations: the place filter on Companies and on All people', () => {
  afterEach(async () => { await disposeAll() })

  const orgRow = (id: number) => ({ id: String(id), name: `Company${id}`, billingStateId: PLACE_ROWS[id - 1].state_id, billingCityId: PLACE_ROWS[id - 1].city_id })
  const personRow = (id: number) => ({
    id: String(id), contactNo: `CON-${id}`, organizationId: String(id), organizationName: `Company${id}`, firstName: 'Person', lastName: `P${id}`, title: null, email: null, phone: null, mobile: null,
    isPrimary: false, contactRole: null, mailingStateId: PLACE_ROWS[id - 1].state_id, mailingCityId: PLACE_ROWS[id - 1].city_id, createdAt: '2026-10-12 10:00:00',
  })

  async function open(search: string, mode: 'real' | 'unavailable' | 'absent' = 'real') {
    const screen = await factsKit({
      search,
      pathname: '/module/crm/marketing/organizations',
      respond: (call) => {
        if (call.path.endsWith('/crm/organizations') && call.method === 'GET') return { ...page(keptIds(call.query).map(orgRow)), ...answerGeo(call, mode) }
        if (call.path.endsWith('/crm/contacts') && call.method === 'GET') return { ...page(keptIds(call.query).map(personRow)), ...answerGeo(call, mode) }
        if (call.path.endsWith('/org-accounts')) return listResponse([], { summary: summary({ total: 5, with_crm: 2, suggestions: 0 }) })
        if (call.path.endsWith('/crm/picklist-values')) return { status: 1, message: 'ok', data: { organizations: {}, contacts: {} } }
        return undefined
      },
    })
    // The menu of the kit, with the people rights switched on for the Contacts row (its address is the kit's own, not written here).
    screen.k.w.sessionStorage.setItem('gtg-sidebar-cache-v3:1:16', JSON.stringify({
      status_code: 200, message: 'ok',
      data: MENU.map((top) => ({ ...top, children: top.children.map((row) => (row.label === 'Contacts' ? { ...row, can_view: 1, can_add: 1, can_edit: 1, can_delete: 1 } : row)) })),
    }))
    const { OrganizationListView } = await import('../../components/domain/crm/organization-list-view')
    await screen.mount(screen.k.h(OrganizationListView), 60)
    await screen.k.tick(40)
    return screen
  }

  it('Companies: draws the bar, sends a chosen state, writes it in the address, narrows the rows and keeps the export on the place', async () => {
    const s = await open('')
    assert.deepEqual(['Region', 'State', 'City'].map((name) => shownPlace(s.k, name)), ['All regions', 'All states', 'All cities'])
    const calls = () => s.to('/crm/organizations').filter((c) => c.method === 'GET')
    assert.equal(calls().at(-1)!.query.get('geo_facets'), '1')
    await pickPlace(s.k, 'State', 'Karnataka (2)')
    assert.equal(calls().at(-1)!.query.get('state'), '3')
    assert.equal(s.router.lastSearch(), 'state=3')
    assert.equal(s.k.all('tbody tr').filter((tr) => tr.textContent?.includes('Company')).length, 2)
    const href = s.k.one('[data-export-href]')?.getAttribute('data-export-href') ?? ''
    assert.match(href, /state=3/)
    assert.ok(!href.includes('geo_facets'))
  })

  it('Companies: no bar when the server cannot filter by place', async () => {
    for (const mode of ['unavailable', 'absent'] as const) {
      const s = await open('', mode)
      absent(s.k.one('[data-geo-filters]'), `no bar for ${mode}`)
      assert.equal(s.k.all('tbody tr').filter((tr) => tr.textContent?.includes('Company')).length, 13)
      await disposeAll()
    }
  })

  it('All people: draws the bar, sends the place with the people request, and keeps the scope in the address', async () => {
    const s = await open('scope=people&zone=west')
    const calls = () => s.to('/crm/contacts').filter((c) => c.method === 'GET')
    assert.equal(calls().at(-1)!.query.get('zone'), 'west')
    assert.equal(calls().at(-1)!.query.get('geo_facets'), '1')
    assert.equal(shownPlace(s.k, 'Region'), 'West (8)')
    await pickPlace(s.k, 'State', 'Gujarat (5)')
    assert.equal(calls().at(-1)!.query.get('state'), '1')
    assert.match(s.router.lastSearch(), /scope=people/)
    assert.match(s.router.lastSearch(), /state=1/)
    assert.equal(s.k.all('tbody tr').filter((tr) => tr.textContent?.includes('Person')).length, 5)
  })
})

describe('Organizations: the place filter on Discovered', () => {
  afterEach(async () => { await disposeAll() })

  it('asks for the options, sends the chosen place with has_crm=0, and draws no bar when the server sends none', async () => {
    const screen = await factsKit({ search: 'zone=west', pathname: '/module/crm/marketing/organizations', respond: () => undefined })
    const { OrgDiscoveredPanel } = await import('../../components/domain/crm/org-account-discovered')
    const { getLaravelContext } = await import('../laravel-context')
    const org = fakeService({
      list: async (params) => ({ ...listResponse([orgItem({ id: 1, name: 'Found School' })], {}), geo_facets: wireFacets(facetsOf(PLACE_ROWS, filterOfParams({ zone: params.zone, state: params.state, city: params.city }))) }),
    })
    await screen.mount(screen.k.h(OrgDiscoveredPanel, { context: getLaravelContext(), service: org.service, links: DEFAULT_LINKS, canCreate: true, onChanged: () => undefined }), 60)
    const asked = org.calls.list.at(-1)!
    assert.equal(asked.has_crm, 0, 'still only the organisations with no CRM organisation')
    assert.equal(asked.zone, 'west')
    assert.equal(asked.geo_facets, '1')
    assert.equal(shownPlace(screen.k, 'Region'), 'West (8)')
    await pickPlace(screen.k, 'State', 'Gujarat (5)')
    assert.equal(org.calls.list.at(-1)!.state, '1')
    assert.match(screen.router.lastSearch(), /state=1/)
    await disposeAll()

    const plain = await factsKit({ search: '', pathname: '/module/crm/marketing/organizations', respond: () => undefined })
    const org2 = fakeService({ list: async () => listResponse([orgItem({ id: 1, name: 'Found School' })], {}) })
    await plain.mount(plain.k.h(OrgDiscoveredPanel, { context: getLaravelContext(), service: org2.service, links: DEFAULT_LINKS, canCreate: true, onChanged: () => undefined }), 60)
    absent(plain.k.one('[data-geo-filters]'), 'a server that sends no place options shows the list as it was')
    assert.equal(org2.calls.list.at(-1)!.geo_facets, '1', 'but the request still asks')
  })
})
