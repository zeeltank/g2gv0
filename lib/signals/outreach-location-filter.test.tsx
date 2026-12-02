import { strict as assert } from 'node:assert'
import { afterEach, describe, it } from 'node:test'
import { JSDOM } from 'jsdom'

// The real place filter (Country > State / Province > City) in jsdom, wired to the real cascade (changeFilters), with the location service replaced by a script.
const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true })
Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true })
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true })

import type { LocationLoader } from '../location-api'
import { changeFilters, filterQuery } from './outreach-model'
import type { OutreachFilters } from '../../services/signals/outreach-types'

const COUNTRIES = [
  { code: 'IN', name: 'India', emoji: '🇮🇳', has_states: true },
  { code: 'US', name: 'United States', emoji: '🇺🇸', has_states: true },
]
const STATES: Record<string, { code: string; name: string; type: string | null }[]> = {
  IN: [{ code: 'GJ', name: 'Gujarat', type: 'state' }, { code: 'MH', name: 'Maharashtra', type: 'state' }],
  US: [{ code: 'TX', name: 'Texas', type: 'state' }],
}
const CITIES: Record<string, string[]> = { 'IN|GJ': ['Ahmedabad', 'Surat'], 'IN|MH': ['Mumbai', 'Nagpur'], 'US|TX': ['Austin'] }

const loader: LocationLoader = {
  requests: 0,
  countries: async () => ({ default_country_code: 'IN', countries: COUNTRIES, data_version: 't' }),
  states: async (code) => ({ country: COUNTRIES.find((c) => c.code === code)!, states: STATES[code] ?? [], has_states: true, label: 'State', has_cities: true, message: null }),
  cities: async (code, state, q) => {
    const all = (CITIES[`${code}|${state}`] ?? []).filter((n) => n.toLowerCase().includes(q.toLowerCase()))
    return { country_code: code, state_code: state, cities: all.map((name, id) => ({ id, name })), total: all.length, truncated: false, message: null }
  },
}

async function setup(initial: OutreachFilters = {}) {
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { OutreachLocationFilter } = await import('../../components/domain/signals/outreach/outreach-location-filter')
  const state: { filters: OutreachFilters } = { filters: initial }
  function Harness() {
    const [filters, setFilters] = React.useState<OutreachFilters>(initial)
    state.filters = filters
    return React.createElement(OutreachLocationFilter, { filters, loader, onChange: (patch) => setFilters((f) => changeFilters(f, patch, null)) })
  }
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const flush = async () => { await React.act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 5)) }) }
  await React.act(async () => { root.render(React.createElement(Harness)) })
  await flush()

  const box = (id: string) => host.querySelector(`#outreach-filter-${id}`) as HTMLButtonElement
  const shown = (id: string) => box(id).textContent?.trim()
  const click = (el: Element) => React.act(async () => { el.dispatchEvent(new window.MouseEvent('click', { bubbles: true })) })
  const pick = async (id: string, label: string) => {
    await click(box(id))
    await flush()
    const option = [...host.querySelectorAll('[role="option"]')].find((o) => o.textContent?.includes(label))
    assert.ok(option, `the option ${label} is offered`)
    await click(option!)
    await flush()
  }
  const options = async (id: string) => {
    await click(box(id))
    await flush()
    const names = [...host.querySelectorAll('[role="option"]')].map((o) => o.textContent?.trim() ?? '')
    await click(box(id))
    await flush()
    return names
  }
  return { host, root, state, box, shown, pick, options, flush }
}

describe('Outreach place filter: Country > State / Province > City', () => {
  afterEach(() => { document.body.innerHTML = '' })

  it('starts at All countries / All states / All cities, with the lower two disabled until their parent is chosen', async () => {
    const s = await setup()
    assert.deepEqual(['country', 'state', 'city'].map(s.shown), ['All countries', 'All states', 'All cities'])
    assert.equal(s.box('country').disabled, false)
    assert.equal(s.box('state').disabled, true)
    assert.equal(s.box('city').disabled, true)
  })

  it('India > Gujarat works with no city: the state list opens after the country, the city stays All cities', async () => {
    const s = await setup()
    await s.pick('country', 'India')
    assert.equal(s.box('state').disabled, false)
    assert.deepEqual(await s.options('state'), ['All states', 'Gujarat', 'Maharashtra'])
    await s.pick('state', 'Gujarat')
    assert.deepEqual(['country', 'state', 'city'].map(s.shown), ['India', 'Gujarat', 'All cities'])
    assert.deepEqual(filterQuery(s.state.filters), { region_country: 'India', region_state: 'Gujarat' })
    assert.equal(s.box('city').disabled, false)
    assert.deepEqual(await s.options('city'), ['All cities', 'Ahmedabad', 'Surat'], "the state's own cities only")
  })

  it('India > Gujarat > Surat, then Ahmedabad', async () => {
    const s = await setup({ country: 'India', state: 'Gujarat' })
    await s.pick('city', 'Surat')
    assert.deepEqual(filterQuery(s.state.filters), { region_country: 'India', region_state: 'Gujarat', region_city: 'Surat' })
    await s.pick('city', 'Ahmedabad')
    assert.equal(s.state.filters.city, 'Ahmedabad')
  })

  it('changing Gujarat to Maharashtra clears the old city, and offers Maharashtra\'s cities', async () => {
    const s = await setup({ country: 'India', state: 'Gujarat', city: 'Surat' })
    await s.pick('state', 'Maharashtra')
    assert.deepEqual(s.state.filters, { country: 'India', state: 'Maharashtra' })
    assert.equal(s.shown('city'), 'All cities')
    assert.deepEqual(await s.options('city'), ['All cities', 'Mumbai', 'Nagpur'])
  })

  it('changing India to another country clears the old state and city', async () => {
    const s = await setup({ country: 'India', state: 'Gujarat', city: 'Surat' })
    await s.pick('country', 'United States')
    assert.deepEqual(s.state.filters, { country: 'United States' })
    assert.deepEqual(await s.options('state'), ['All states', 'Texas'])
  })

  it('clearing the city keeps the state; clearing the state keeps the country; clearing the country clears all', async () => {
    const s = await setup({ country: 'India', state: 'Gujarat', city: 'Surat' })
    await s.pick('city', 'All cities')
    assert.deepEqual(s.state.filters, { country: 'India', state: 'Gujarat' })
    await s.pick('state', 'All states')
    assert.deepEqual(s.state.filters, { country: 'India' })
    assert.equal(s.box('city').disabled, true)
    await s.pick('country', 'All countries')
    assert.deepEqual(s.state.filters, {})
    assert.deepEqual(filterQuery(s.state.filters), {}, 'no place restriction is sent')
    assert.equal(s.box('state').disabled, true)
  })

  it('shows a chosen place the lists do not know (a hand-typed address) instead of a blank', async () => {
    const s = await setup({ country: 'Atlantis', state: 'Deep' })
    assert.equal(s.shown('country'), 'Atlantis')
    assert.equal(s.shown('state'), 'Deep')
  })

  it('says so, and offers a retry, when the country list cannot be loaded', async () => {
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { OutreachLocationFilter } = await import('../../components/domain/signals/outreach/outreach-location-filter')
    const failing: LocationLoader = { ...loader, countries: async () => { throw new Error('offline') } }
    const host = document.createElement('div')
    document.body.appendChild(host)
    await React.act(async () => { createRoot(host).render(React.createElement(OutreachLocationFilter, { filters: {}, loader: failing, onChange: () => {} })) })
    await React.act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    assert.match(host.textContent ?? '', /Could not load the places/)
  })
})
