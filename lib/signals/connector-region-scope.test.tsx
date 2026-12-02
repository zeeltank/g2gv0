import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { absent, says } from '../agent/assertions'
import { CITIES, fakeGeoApi, STATES, ZONES } from '../geo/geo-fixtures'
import type { DataConnectorInfo } from '../../services/signals/opportunities'
import { connectorRegions, selectionsOf } from '../../components/domain/signals/connector-region-scope'

/**
 * "Target Region Scope" of the Add / Configure Connector window: the free-text "Country | State | City" box is the Region > State > City lists now (the same as Generate Signals), as chips. The real
 * window, with the connector service replaced by a recorder and `fetch` by a small place server (the zones, states and cities of lib/geo/geo-fixtures.ts). Proves what a connector is SAVED with.
 */

const real = globalThis.fetch
const restore: Array<() => void> = []
afterEach(async () => { await disposeAll(); for (const fn of restore.splice(0)) fn() })

function placeServer(available = true) {
  globalThis.fetch = (async (input: unknown) => {
    const url = new URL(String(input), 'http://test.local')
    const body = (data: unknown[], meta: Record<string, unknown> = {}) => new Response(JSON.stringify({ status: 1, data: available ? data : [], meta: { available, ...meta } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    if (url.pathname.endsWith('/signals/locations/countries')) return new Response(JSON.stringify({ status: 1, data: { default_country_code: 'IN', countries: [{ code: 'IN', name: 'India', emoji: null, has_states: true }], data_version: 't' } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    if (url.pathname.endsWith('/geo/zones')) return body(ZONES)
    if (url.pathname.endsWith('/geo/states')) return body(STATES.filter((s) => !url.searchParams.get('zone') || s.zone === url.searchParams.get('zone')))
    if (url.pathname.endsWith('/geo/cities')) { const list = CITIES[Number(url.searchParams.get('state_id'))] ?? []; return body(list, { total: list.length, truncated: false }) }
    return new Response(JSON.stringify({ status: 1, data: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch
  restore.push(() => { globalThis.fetch = real })
}

async function open(options: { connector?: Partial<DataConnectorInfo>; mode?: 'create' | 'edit'; available?: boolean } = {}) {
  placeServer(options.available ?? true)
  const k = await kit()
  const { opportunitiesService } = await import('../../services/signals/opportunities')
  const saved: Array<{ action: string; body: Record<string, unknown> }> = []
  const svc = opportunitiesService as unknown as Record<string, unknown>
  svc.createConnector = async (_c: unknown, body: Record<string, unknown>) => { saved.push({ action: 'create', body }); return { status: 1, data: { id: 5, ...body } } }
  svc.updateConnector = async (_c: unknown, id: number, body: Record<string, unknown>) => { saved.push({ action: 'update', body }); return { status: 1, data: { id, ...body } } }
  svc.saveConnectorSchedule = async () => ({ status: 1, data: {} })
  const { ConnectorFormDialog } = await import('../../components/domain/signals/connector-form-dialog')
  const connector = options.connector ? ({ id: 5, type: 'public_web_page', name: 'News', url: 'https://example.com/n', external_account_id: null, product_key: 'scholarclone', offer_id: null, customer_model: 'b2b', regions: null, sync_enabled: true, schedule_enabled: true, schedule_interval_minutes: 60, schedule_timezone: 'Asia/Kolkata', ...options.connector } as DataConnectorInfo) : null
  await k.render(k.h(ConnectorFormDialog, { context: { organizationId: 1, subInstituteId: 1, userId: 1 }, open: true, mode: options.mode ?? 'create', connector, products: [], defaultType: 'public_web_page', onClose: () => undefined, onSaved: () => undefined, ...(options.available === false ? { geo: fakeGeoApi({ available: false }).api } : {}) }))
  await k.tick(60)

  const type = async (el: HTMLInputElement, text: string) => {
    const set = Object.getOwnPropertyDescriptor(k.w.HTMLInputElement.prototype, 'value')!.set!
    await k.act(async () => { set.call(el, text); el.dispatchEvent(new k.w.Event('input', { bubbles: true })) })
  }
  const fill = async () => {
    await type(k.one('input[placeholder^="e.g. Industry Procurement"]') as HTMLInputElement, 'News watch')
    await type(k.one('input[placeholder^="https://example.com/tenders"]') as HTMLInputElement, 'https://example.com/news')
  }
  const chooseIn = async (id: string, label: string) => {
    await k.click(k.one(`#${id}`)!)
    await k.tick(30)
    const option = k.all('[role="option"]').find((o) => o.querySelector('span')?.textContent?.trim() === label)
    assert.ok(option, `${label} is offered in ${id}: ${k.all('[role="option"]').map((o) => o.textContent).join(' | ')}`)
    await k.click(option)
    await k.tick(30)
  }
  const chips = () => k.all('[aria-label="Chosen places"] li').map((li) => li.querySelector('span')?.textContent ?? '')
  const submit = async () => { await k.click(k.all('button').find((b) => /Create Connector|Save Changes/.test(b.textContent ?? ''))!); await k.tick(60) }
  return { k, saved, fill, chooseIn, chips, submit, type }
}

describe('the connector window: Target Region Scope', () => {
  it('opens on India as a whole, as one chip, and an untouched form saves exactly the older payload (India, no state, no city)', async () => {
    const s = await open()
    assert.deepEqual(s.chips(), ['India - all states'])
    await s.fill()
    await s.submit()
    assert.equal(s.saved.length, 1)
    assert.deepEqual(s.saved[0].body.regions, [{ country: 'India', state: null, city: null }])
  })

  it('has no free-text region box any more: the lists are there, with the data credit once, and Pan-India and All Global stay as quick choices', async () => {
    const s = await open()
    absent(s.k.one('input[placeholder="e.g. India | Maharashtra | Mumbai"]'), 'the "Country | State | City" text box is gone')
    assert.ok(s.k.one('#region-zone') && s.k.one('#region-state') && s.k.one('#region-city'), 'Region, State and City lists')
    assert.equal(s.k.all('[data-geo-credit]').length, 1)
    assert.deepEqual(s.k.all('[role="group"][aria-label="Quick choices"] button').map((b) => b.textContent), ['Pan-India', 'All Global'])
    says(s.k.bodyText(), 'Target Region Scope')
  })

  it('a whole zone: choosing a Region and adding it saves one place with the zone and no state or city', async () => {
    const s = await open()
    await s.fill()
    await s.chooseIn('region-zone', 'West')
    await s.k.click(s.k.withText('Add place')!)
    await s.k.tick(30)
    assert.deepEqual(s.chips(), ['India - all states', 'West zone, India'])
    await s.k.click(s.k.one('button[aria-label="Remove India - all states"]')!)
    await s.k.tick(20)
    assert.deepEqual(s.chips(), ['West zone, India'])
    await s.submit()
    assert.deepEqual(s.saved[0].body.regions, [{ country: 'India', state: null, city: null, zone: 'west', country_code: 'IN' }])
  })

  it('a state and a city: saved with the names and the dataset\'s codes, none of our ids', async () => {
    const s = await open()
    await s.fill()
    await s.chooseIn('region-state', 'Gujarat')
    await s.chooseIn('region-city', 'Surat')
    await s.k.click(s.k.withText('Add place')!)
    await s.k.tick(30)
    assert.ok(s.chips().includes('Surat, Gujarat, India'))
    await s.submit()
    const regions = s.saved[0].body.regions as Array<Record<string, unknown>>
    assert.deepEqual(regions.at(-1), { country: 'India', state: 'Gujarat', city: 'Surat', country_code: 'IN', state_code: 'GJ', city_id: 102 })
    assert.doesNotMatch(JSON.stringify(regions), /state_id|stateId/)
  })

  it('what is picked but not added is added when the form is saved', async () => {
    const s = await open()
    await s.fill()
    await s.chooseIn('region-state', 'Maharashtra')
    await s.submit()
    const regions = s.saved[0].body.regions as Array<Record<string, unknown>>
    assert.ok(regions.some((r) => r.state === 'Maharashtra' && r.state_code === 'MH'), 'Maharashtra was saved')
  })

  it('an edited connector shows its saved places as chips and saves them back as they were (older places included)', async () => {
    const s = await open({ mode: 'edit', connector: { regions: [{ country: 'India', state: 'Gujarat', city: null }, { country: 'India', state: null, city: null, zone: 'south' }] } })
    assert.deepEqual(s.chips(), ['Gujarat, India', 'South zone, India'])
    await s.submit()
    assert.deepEqual(s.saved[0].body.regions, [{ country: 'India', state: 'Gujarat', city: null }, { country: 'India', state: null, city: null, zone: 'south' }])
  })

  it('without the place data the plain boxes remain and a typed place is saved as words', async () => {
    const s = await open({ available: false })
    await s.fill()
    assert.equal((s.k.one('input#region-state') as HTMLInputElement).type, 'text')
    await s.type(s.k.one('input#region-state') as HTMLInputElement, 'Gujarat')
    await s.submit()
    const regions = s.saved[0].body.regions as Array<Record<string, unknown>>
    assert.deepEqual(regions.at(-1), { country: 'India', state: 'Gujarat', city: null, country_code: 'IN' })
  })
})

describe('the connector regions as lists', () => {
  it('reads a saved connector\'s places (null levels are no level) and writes them back in the older shape plus only the keys a place has', () => {
    const saved = [{ country: 'India', state: 'Goa', city: null }, { country: 'India', state: null, city: null, zone: 'west' }, { country: 'India', state: 'Gujarat', city: 'Surat', country_code: 'IN', state_code: 'GJ', city_id: 102 }]
    const list = selectionsOf(saved)
    assert.deepEqual(list, [{ country: 'India', state: 'Goa' }, { country: 'India', zone: 'west' }, { country: 'India', state: 'Gujarat', city: 'Surat', country_code: 'IN', state_code: 'GJ', city_id: 102 }])
    assert.deepEqual(connectorRegions(list), [{ country: 'India', state: 'Goa', city: null }, { country: 'India', state: null, city: null, zone: 'west' }, ...saved.slice(2)])
    assert.deepEqual(connectorRegions([]), [{ country: 'India', state: null, city: null }], 'no place is India as a whole, as ever')
    assert.deepEqual(selectionsOf([{ country: '', state: null, city: null }, null as never]), [], 'an unusable saved place is skipped')
  })
})
