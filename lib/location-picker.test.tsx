import { strict as assert } from 'node:assert'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { JSDOM } from 'jsdom'

// A real render of the real Region form in jsdom, with both services replaced by scripts (the older location lists and the place data). No backend is involved.
// REPLACED ON PURPOSE (2 Dec 2026, GEO-CONTRACT 9.2): this file used to pin "State and City are free text and nothing is ever looked up" for every country. That is now true only where the place
// data is not set up or has no states for the country (the first describe below keeps every one of those assertions); where it is set up, India is Region > State > City (the second).
const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true })
Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true })
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true })

import type { LocationService } from './location-api'
import { commitPending, regionsPayload, type RegionDraft } from './region-scope'
import { fakeGeoApi } from './geo/geo-fixtures'

const COUNTRIES = [
  { code: 'IN', name: 'India', emoji: '🇮🇳', has_states: true },
  { code: 'SG', name: 'Singapore', emoji: '🇸🇬', has_states: true },
  { code: 'US', name: 'United States', emoji: '🇺🇸', has_states: true },
]
const ctx = { organizationId: 1, subInstituteId: 1, userId: 1 } as never

function makeService() {
  const calls = { countries: 0, states: 0, cities: 0 }
  const service: LocationService = {
    getLocationCountries: async () => { calls.countries += 1; return { data: { default_country_code: 'IN', countries: COUNTRIES, data_version: 't' } } },
    getLocationStates: async () => { calls.states += 1; throw new Error('older state lookups must never be made') },
    getLocationCities: async () => { calls.cities += 1; throw new Error('older city lookups must never be made') },
  }
  return { service, calls }
}

async function setup(initial: Partial<RegionDraft> = {}, effectiveCountry = 'India', opts: { wrapInForm?: boolean; geoAvailable?: boolean } = {}) {
  const { createLocationLoader } = await import('./location-api')
  const { LocationPicker } = await import('../components/domain/signals/location-picker')
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { service, calls } = makeService()
  const loader = createLocationLoader(service, ctx)
  const geo = fakeGeoApi({ available: opts.geoAvailable ?? false })

  const latest: { draft: RegionDraft; history: RegionDraft[] } = { draft: { country: '', state: '', city: '', ...initial }, history: [] }
  const submitted = { count: 0 }
  function Harness() {
    const [draft, setDraft] = React.useState<RegionDraft>(latest.draft)
    latest.draft = draft
    const picker = React.createElement(LocationPicker, { context: ctx, draft, effectiveCountry, loader, geo: geo.api, onDraft: (next: RegionDraft) => { latest.history.push(next); setDraft(next) } })
    return opts.wrapInForm ? React.createElement('form', { onSubmit: (e: Event) => { e.preventDefault(); submitted.count += 1 } }, picker) : picker
  }
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const flush = async () => { await React.act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve() }) }
  await React.act(async () => { root.render(React.createElement(Harness)) })
  await flush()

  const trigger = (id: string) => host.querySelector(`#${id}`) as HTMLButtonElement
  const input = (id: string) => host.querySelector(`input#${id}`) as HTMLInputElement
  const click = (el: Element) => React.act(async () => { el.dispatchEvent(new window.MouseEvent('click', { bubbles: true })) })
  const openCountry = async () => { await click(trigger('region-country')); await flush() }
  const searchBox = () => host.querySelector('input[role="searchbox"]') as HTMLInputElement
  const setValue = async (el: HTMLInputElement, text: string) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!
    await React.act(async () => { setter.call(el, text); el.dispatchEvent(new window.Event('input', { bubbles: true })) })
    await flush()
  }
  const key = async (el: Element, name: string) => { await React.act(async () => { el.dispatchEvent(new window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })) }); await flush() }
  const options = () => Array.from(host.querySelectorAll('[role="option"]')).map((o) => o.textContent?.replace(/\s+/g, ' ').trim() ?? '')
  const optionLabels = () => Array.from(host.querySelectorAll('[role="option"]')).map((o) => o.querySelector('span')?.textContent?.trim() ?? '')
  const chooseCountry = async (label: string) => {
    await openCountry()
    const el = Array.from(host.querySelectorAll('[role="option"]')).find((o) => (o.textContent ?? '').includes(label))
    assert.ok(el, `an option "${label}" is listed`)
    await click(el)
    await flush()
  }
  /** Opens one of the place lists by its id and chooses an option by its words. */
  const choose = async (id: string, label: string) => {
    await click(trigger(id)); await flush()
    const el = Array.from(host.querySelectorAll('[role="option"]')).find((o) => o.querySelector('span')?.textContent?.trim() === label)
    assert.ok(el, `${label} is offered in ${id}: ${optionLabels().join(' | ')}`)
    await click(el); await flush()
  }
  const text = (id: string) => trigger(id).textContent?.replace(/\s+/g, ' ').trim() ?? ''

  return { host, latest, calls, geo, submitted, trigger, input, openCountry, searchBox, setValue, key, options, optionLabels, chooseCountry, choose, text, flush, click, unmount: () => React.act(async () => root.unmount()) }
}

describe('Region form without the place data (not set up, or no states for the country): searchable Country, typed State and City', () => {
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }))
  afterEach(() => mock.timers.reset())

  it('a new selection starts on India, with a Country dropdown and two plain text inputs with the requested placeholders', async () => {
    const t = await setup()
    assert.match(t.text('region-country'), /India/)
    assert.equal(t.trigger('region-country').getAttribute('role'), 'combobox')
    assert.equal(t.input('region-state').type, 'text')
    assert.equal(t.input('region-state').placeholder, 'Enter state / province')
    assert.equal(t.input('region-city').type, 'text')
    assert.equal(t.input('region-city').placeholder, 'Enter city')
    assert.equal(t.host.querySelectorAll('[role="combobox"]').length, 1, 'only the country is a dropdown')
    assert.equal(t.host.querySelectorAll('[data-geo-credit]').length, 0, 'no data credit without the data')
    await t.unmount()
  })

  it('never looks up states or cities (older lists or the place data), and shows no suggestions or menus for them', async () => {
    const t = await setup({ country: 'India', countryCode: 'IN' })
    await t.setValue(t.input('region-state'), 'Gu')
    await t.setValue(t.input('region-city'), 'Sur')
    assert.deepEqual(t.calls, { countries: 1, states: 0, cities: 0 })
    assert.deepEqual(t.geo.calls.states, [], 'the place data was asked only whether it is set up (zones), never for states')
    assert.deepEqual(t.geo.calls.cities, [])
    assert.equal(t.host.querySelectorAll('[role="listbox"]').length, 0)
    assert.equal(t.input('region-state').getAttribute('list'), null, 'no datalist either')
    await t.unmount()
  })

  it('a saved country is shown as it is and is never replaced by India', async () => {
    const t = await setup({ country: 'Singapore' }, 'Singapore')
    assert.match(t.text('region-country'), /Singapore/)
    assert.doesNotMatch(t.text('region-country'), /India/)
    assert.equal(t.latest.history.length, 0, 'nothing is written until the person changes something')
    await t.unmount()
  })

  it('country search still works: case-insensitive, finds Singapore and others, says so when nothing matches', async () => {
    const t = await setup()
    await t.openCountry()
    assert.equal(t.options().length, COUNTRIES.length)
    await t.setValue(t.searchBox(), 'SINGA')
    assert.equal(t.options().length, 1)
    assert.match(t.options()[0], /Singapore/)
    await t.setValue(t.searchBox(), 'unit')
    assert.match(t.options()[0], /United States/)
    await t.setValue(t.searchBox(), 'zzz')
    assert.match(t.host.textContent ?? '', /No country matches your search/)
    await t.unmount()
  })

  it('India + Gujarat + Surat typed by hand is what the draft holds, and becomes a place with no catalogue ids', async () => {
    const t = await setup()
    await t.setValue(t.input('region-state'), 'Gujarat')
    await t.setValue(t.input('region-city'), 'Surat')
    const d = t.latest.draft
    assert.deepEqual([d.country, d.state, d.city, d.stateCode, d.cityId], ['India', 'Gujarat', 'Surat', undefined, undefined])
    assert.deepEqual(commitPending([], d).list, [{ country: 'India', state: 'Gujarat', city: 'Surat', country_code: 'IN' }])
    await t.unmount()
  })

  it('India + a typed Maharashtra + Mumbai, and Singapore + a typed region and city, are both accepted', async () => {
    const t = await setup()
    await t.setValue(t.input('region-state'), 'Maharashtra')
    await t.setValue(t.input('region-city'), 'Mumbai')
    assert.deepEqual(commitPending([], t.latest.draft).list, [{ country: 'India', state: 'Maharashtra', city: 'Mumbai', country_code: 'IN' }])
    await t.chooseCountry('Singapore')
    await t.setValue(t.input('region-state'), 'My Region')
    await t.setValue(t.input('region-city'), 'Anywhere')
    assert.deepEqual(commitPending([], t.latest.draft).list, [{ country: 'Singapore', state: 'My Region', city: 'Anywhere', country_code: 'SG' }])
    await t.unmount()
  })

  it('changing the country keeps the typed state and city', async () => {
    const t = await setup({ country: 'India', countryCode: 'IN', state: 'Gujarat', city: 'Surat' })
    assert.equal(t.input('region-state').value, 'Gujarat')
    await t.chooseCountry('Singapore')
    assert.deepEqual([t.latest.draft.country, t.latest.draft.state, t.latest.draft.city, t.latest.draft.countryCode], ['Singapore', 'Gujarat', 'Surat', 'SG'])
    assert.equal(t.input('region-state').value, 'Gujarat')
    assert.equal(t.input('region-city').value, 'Surat')
    await t.unmount()
  })

  it('state and city are optional, and a city may be given without a state', async () => {
    const t = await setup()
    assert.deepEqual(commitPending([], { country: 'India', state: '', city: '' }).problems, [])
    await t.setValue(t.input('region-city'), 'Pune')
    const r = commitPending([], t.latest.draft)
    assert.deepEqual(r.problems, [])
    assert.deepEqual(r.list, [{ country: 'India', city: 'Pune', country_code: 'IN' }])
    await t.unmount()
  })

  it('values already on the form (an edited place) are shown as they are, even for a country the list does not know', async () => {
    const t = await setup({ country: 'Atlantis', state: 'Deep', city: 'Poseidonis' }, 'Atlantis')
    assert.match(t.text('region-country'), /Atlantis/)
    assert.equal(t.input('region-state').value, 'Deep')
    assert.equal(t.input('region-city').value, 'Poseidonis')
    assert.doesNotMatch(t.host.textContent ?? '', /India/)
    await t.unmount()
  })

  it('Enter in State or City never submits a surrounding form, and the country keyboard flow still works', async () => {
    const t = await setup({ country: 'India', countryCode: 'IN' }, 'India', { wrapInForm: true })
    await t.key(t.input('region-state'), 'Enter')
    await t.key(t.input('region-city'), 'Enter')
    assert.equal(t.submitted.count, 0)
    await t.openCountry()
    await t.key(t.searchBox(), 'ArrowDown')
    await t.key(t.searchBox(), 'Enter')
    assert.equal(t.latest.draft.country, 'Singapore')
    assert.equal(t.submitted.count, 0)
    await t.unmount()
  })

  it('a country the place data holds no states for (Singapore) keeps the plain boxes even when the data IS set up', async () => {
    const t = await setup({ country: 'Singapore', countryCode: 'SG' }, 'Singapore', { geoAvailable: true })
    assert.deepEqual(t.geo.calls.states, [{ country: 'SG', zone: null }], 'its states were asked for')
    assert.equal(t.input('region-state').type, 'text', 'and none came back, so the state is typed')
    assert.equal(t.input('region-city').type, 'text')
    assert.equal(t.host.querySelectorAll('[data-geo-credit]').length, 0)
    await t.unmount()
  })
})

describe('Region form with the place data: India is Region > State > City', () => {
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }))
  afterEach(() => mock.timers.reset())

  it('draws Region, State and City as three searchable lists for India, with City off and saying why, and the data credit once', async () => {
    const t = await setup({}, 'India', { geoAvailable: true })
    assert.deepEqual(['region-country', 'region-zone', 'region-state', 'region-city'].map((id) => t.trigger(id)?.getAttribute('role')), ['combobox', 'combobox', 'combobox', 'combobox'])
    assert.equal(t.input('region-state'), null, 'State is a list now, not a text box')
    assert.equal(t.trigger('region-city').disabled, true, 'City is off until a state is chosen')
    assert.match(t.host.textContent ?? '', /Choose a state first\./)
    assert.equal(t.host.querySelectorAll('[data-geo-credit]').length, 1)
    assert.match(t.host.querySelector('[data-geo-credit]')?.textContent ?? '', /Countries States Cities Database \(ODbL\)/)
    assert.deepEqual(t.calls, { countries: 1, states: 0, cities: 0 }, 'the older lists are not used')
    await t.unmount()
  })

  it('lists the six regions, and choosing one narrows the State list to its own states', async () => {
    const t = await setup({}, 'India', { geoAvailable: true })
    await t.click(t.trigger('region-zone')); await t.flush()
    assert.deepEqual(t.optionLabels(), ['North', 'Central', 'East', 'West', 'South', 'North-East'])
    await t.key(t.searchBox(), 'Escape')
    await t.choose('region-zone', 'West')
    assert.equal(t.latest.draft.zone, 'west')
    assert.deepEqual(t.geo.calls.states.at(-1), { country: 'IN', zone: 'west' }, 'the server was asked for the states of that region')
    await t.click(t.trigger('region-state')); await t.flush()
    assert.deepEqual(t.optionLabels(), ['Gujarat', 'Maharashtra'])
    await t.unmount()
  })

  it('a Region alone is a whole-zone place (country India, zone, no state or city), sent with the zone and nothing of ours', async () => {
    const t = await setup({}, 'India', { geoAvailable: true })
    await t.choose('region-zone', 'West')
    const placed = commitPending([], t.latest.draft)
    assert.deepEqual(placed.problems, [])
    assert.deepEqual(placed.list, [{ country: 'India', zone: 'west', country_code: 'IN' }])
    assert.deepEqual(regionsPayload(placed.list), { regions: [{ country: 'India', zone: 'west', country_code: 'IN' }] })
  })

  it('a State is the place (the zone leaves the place, the dataset code goes with the name), and a City adds the dataset id; our own ids never reach the place', async () => {
    const t = await setup({}, 'India', { geoAvailable: true })
    await t.choose('region-zone', 'West')
    await t.choose('region-state', 'Gujarat')
    assert.deepEqual([t.latest.draft.state, t.latest.draft.stateCode, t.latest.draft.stateId, t.latest.draft.zone], ['Gujarat', 'GJ', 1, 'west'], 'the draft keeps what it needs to narrow the lists')
    assert.equal(t.trigger('region-city').disabled, false, 'City is on under a chosen state')
    assert.deepEqual(t.geo.calls.cities.at(-1), { stateId: 1, q: '', limit: 50 })
    await t.choose('region-city', 'Surat')
    assert.deepEqual([t.latest.draft.city, t.latest.draft.cityId], ['Surat', 102], 'the city carries the DATASET id (source_id), not ours')
    const placed = commitPending([], t.latest.draft)
    assert.deepEqual(placed.list, [{ country: 'India', state: 'Gujarat', city: 'Surat', country_code: 'IN', state_code: 'GJ', city_id: 102 }])
    const sent = JSON.stringify(regionsPayload(placed.list))
    assert.doesNotMatch(sent, /zone|state_id|stateId/, 'no zone for a state, and none of our ids')
    await t.unmount()
  })

  it('CASCADE: choosing another region clears the state and the city; choosing another state clears the city; clearing the state clears the city', async () => {
    const t = await setup({}, 'India', { geoAvailable: true })
    await t.choose('region-zone', 'West')
    await t.choose('region-state', 'Gujarat')
    await t.choose('region-city', 'Surat')
    await t.choose('region-state', 'Maharashtra')
    assert.deepEqual([t.latest.draft.state, t.latest.draft.city, t.latest.draft.cityId], ['Maharashtra', '', undefined], 'another state: the city of the old one is gone')
    await t.choose('region-city', 'Pune')
    await t.click(t.host.querySelector('button[aria-label="Clear State / Province / Region"]')!); await t.flush()
    assert.deepEqual([t.latest.draft.state, t.latest.draft.city, t.latest.draft.zone], ['', '', 'west'], 'cleared state: the city goes, the region stays')
    assert.equal(t.trigger('region-city').disabled, true)
    await t.choose('region-state', 'Gujarat')
    await t.choose('region-zone', 'South')
    assert.deepEqual([t.latest.draft.zone, t.latest.draft.state, t.latest.draft.city], ['south', '', ''], 'another region: state and city are gone')
    await t.unmount()
  })

  it('searches the cities on the server as the person types', async () => {
    const t = await setup({}, 'India', { geoAvailable: true })
    await t.choose('region-state', 'Gujarat')
    await t.click(t.trigger('region-city')); await t.flush()
    await t.setValue(t.searchBox(), 'vad')
    await act300(t)
    assert.deepEqual(t.geo.calls.cities.at(-1), { stateId: 1, q: 'vad', limit: 50 })
    assert.deepEqual(t.optionLabels(), ['Vadodara'])
    await t.unmount()
  })

  it('another country the data has states for lists them (no Region), and its city is typed', async () => {
    const t = await setup({}, 'India', { geoAvailable: true })
    await t.chooseCountry('United States')
    assert.equal(t.trigger('region-zone'), null, 'regions are zones of India')
    await t.choose('region-state', 'Oregon')
    assert.deepEqual([t.latest.draft.country, t.latest.draft.state, t.latest.draft.stateCode], ['United States', 'Oregon', 'OR'])
    await t.setValue(t.input('region-city'), 'Salem')
    assert.deepEqual(commitPending([], t.latest.draft).list, [{ country: 'United States', state: 'Oregon', city: 'Salem', country_code: 'US', state_code: 'OR' }])
    await t.unmount()
  })

  it('changing the country drops what was chosen from the lists (a state of India is not a state of Singapore), but keeps typed words', async () => {
    const t = await setup({}, 'India', { geoAvailable: true })
    await t.choose('region-zone', 'West')
    await t.choose('region-state', 'Gujarat')
    await t.chooseCountry('Singapore')
    assert.deepEqual([t.latest.draft.country, t.latest.draft.zone, t.latest.draft.state, t.latest.draft.stateId], ['Singapore', undefined, '', undefined])
    await t.unmount()
  })

  it('names every list (label, role, state): the keyboard opens State with Down, Enter chooses, and focus returns to it', async () => {
    const t = await setup({}, 'India', { geoAvailable: true })
    const state = t.trigger('region-state')
    await t.key(state, 'ArrowDown')
    assert.equal(state.getAttribute('aria-expanded'), 'true')
    await t.key(t.searchBox(), 'ArrowDown')
    await t.key(t.searchBox(), 'Enter')
    assert.equal(t.latest.draft.state, 'Maharashtra', 'the second state was chosen from the keyboard')
    assert.equal(document.activeElement, state)
    assert.ok(t.host.querySelector('label[for="region-zone"]') && t.host.querySelector('label[for="region-state"]') && t.host.querySelector('label[for="region-city"]'), 'each list has its label')
    await t.unmount()
  })
})

/** The city search waits for typing to stop; the mocked clock is moved past it. */
async function act300(t: Awaited<ReturnType<typeof setup>>) {
  mock.timers.tick(300)
  await t.flush()
}
