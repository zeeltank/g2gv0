import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { axeViolations } from '../agent/a11y'
import { absent, says } from '../agent/assertions'
import type { GeoApi } from '../../services/geo/geo'
import { fakeGeoApi } from './geo-fixtures'
import { emptyPlace, placeIds, type GeoPlace } from './geo-model'

/**
 * The State > City picker of the forms: the real component, the place API as a script. Positive assertions throughout: the list IS offered, the value IS reported, the words ARE kept.
 */

async function open(options: { initial?: Partial<GeoPlace>; api?: GeoApi; available?: boolean; country?: string; fallback?: boolean; overrides?: Partial<GeoApi> } = {}) {
  const k = await kit()
  const { React } = k
  const { GeoPlacePicker } = await import('../../components/domain/geo/geo-place-picker')
  const fake = fakeGeoApi({ available: options.available, overrides: options.overrides })
  const api = options.api ?? fake.api
  const history: GeoPlace[] = []
  const latest: { place: GeoPlace } = { place: { ...emptyPlace(), ...options.initial } }

  function Harness() {
    const [place, setPlace] = React.useState<GeoPlace>(latest.place)
    latest.place = place
    return k.h(GeoPlacePicker, {
      value: place, onChange: (next: GeoPlace) => { history.push(next); setPlace(next) }, api, country: options.country,
      fallback: options.fallback ? k.h('p', { 'data-fallback': true }, 'the plain boxes') : undefined,
    })
  }
  await k.render(k.h(Harness))
  await k.tick(20)

  const trigger = (id: string) => k.one(`#${id}`) as HTMLButtonElement | null
  const text = (id: string) => k.one(`input#${id}`) as HTMLInputElement | null
  const options_ = () => k.all('[role="option"]').map((o) => o.querySelector('span')?.textContent?.trim() ?? '')
  const openList = async (id: string) => { await k.click(trigger(id)!); await k.tick(30) }
  const choose = async (id: string, label: string) => {
    await openList(id)
    const option = k.all('[role="option"]').find((o) => o.textContent?.includes(label))
    assert.ok(option, `${label} is offered: ${options_().join(' | ')}`)
    await k.click(option)
    await k.tick(30)
  }
  const type = async (el: HTMLInputElement, words: string) => {
    const set = Object.getOwnPropertyDescriptor(k.w.HTMLInputElement.prototype, 'value')!.set!
    await k.act(async () => { set.call(el, words); el.dispatchEvent(new k.w.Event('input', { bubbles: true })) })
    await k.tick(30)
  }
  return { k, fake, history, latest, trigger, text, options: options_, openList, choose, type }
}

describe('the place picker: State then City', () => {
  afterEach(disposeAll)

  it('shows "loading" until the states arrive, then a State list, a City list that is off and says why, and the data credit once', async () => {
    let release: (() => void) | null = null
    const gate = new Promise<void>((resolve) => { release = resolve })
    const { api } = fakeGeoApi()
    const slow: GeoApi = { ...api, states: async (c, z) => { await gate; return api.states(c, z) } }
    const s = await open({ api: slow })
    says(s.k.bodyText(), 'Loading places')
    assert.equal(s.k.one('[data-geo-place]')?.getAttribute('data-geo-place'), 'loading')
    assert.equal(s.k.one('[data-geo-place]')?.getAttribute('aria-busy'), 'true')
    release!()
    await s.k.tick(30)
    assert.equal(s.k.one('[data-geo-place]')?.getAttribute('data-geo-place'), 'ready')
    assert.equal(s.trigger('geo-state')?.getAttribute('role'), 'combobox')
    assert.equal(s.trigger('geo-city')?.disabled, true, 'City is off until a state is chosen')
    says(s.k.bodyText(), 'Choose a state first.')
    assert.equal(s.k.all('[data-geo-credit]').length, 1, 'the credit is shown once')
    says(s.k.one('[data-geo-credit]')?.textContent, 'Place data: Countries States Cities Database (ODbL)')
  })

  it('lists the states of India, searchable, and choosing one reports its id and name and clears the city', async () => {
    const s = await open()
    await s.openList('geo-state')
    assert.deepEqual(s.options(), ['Gujarat', 'Maharashtra', 'Karnataka', 'Delhi', 'Tamil Nadu', 'Other / not in the list'])
    await s.k.press('Escape', s.k.one('input[role="searchbox"]')!)
    await s.k.tick(20)
    await s.choose('geo-state', 'Gujarat')
    assert.deepEqual(s.latest.place, { stateId: 1, cityId: null, state: 'Gujarat', city: '' })
    assert.equal(s.trigger('geo-state')?.textContent?.trim(), 'Gujarat')
    assert.equal(s.trigger('geo-city')?.disabled, false, 'City is on under a chosen state')
    assert.deepEqual(s.fake.calls.states, [{ country: 'IN', zone: null }])
  })

  it('searches the state list as you type', async () => {
    const s = await open()
    await s.openList('geo-state')
    const search = s.k.one('input[role="searchbox"]') as HTMLInputElement
    await s.type(search, 'kar')
    assert.deepEqual(s.options(), ['Karnataka', 'Other / not in the list'], 'the way out is always last')
  })

  it('lists the chosen state\'s cities, searched on the server as you type, and choosing one reports its id and name', async () => {
    const s = await open({ initial: { stateId: 1, state: 'Gujarat' } })
    assert.deepEqual(s.fake.calls.cities.at(-1), { stateId: 1, q: '', limit: 50 })
    await s.openList('geo-city')
    assert.deepEqual(s.options(), ['Ahmedabad', 'Surat', 'Vadodara', 'Other / not in the list'])
    await s.type(s.k.one('input[role="searchbox"]') as HTMLInputElement, 'sur')
    await s.k.tick(300)
    assert.deepEqual(s.fake.calls.cities.at(-1), { stateId: 1, q: 'sur', limit: 50 }, 'the search went to the server')
    assert.deepEqual(s.options(), ['Surat', 'Other / not in the list'])
    await s.k.click(s.k.all('[role="option"]').find((o) => o.textContent === 'Surat')!)
    await s.k.tick(30)
    assert.deepEqual(s.latest.place, { stateId: 1, cityId: 12, state: 'Gujarat', city: 'Surat' })
  })

  it('CASCADE: choosing another state clears the city that belonged to the old one', async () => {
    const s = await open({ initial: { stateId: 1, cityId: 11, state: 'Gujarat', city: 'Ahmedabad' } })
    assert.equal(s.trigger('geo-city')?.textContent?.trim(), 'Ahmedabad')
    await s.choose('geo-state', 'Maharashtra')
    assert.deepEqual(s.latest.place, { stateId: 2, cityId: null, state: 'Maharashtra', city: '' })
    assert.equal(s.trigger('geo-city')?.textContent?.trim(), 'Choose a city')
    assert.deepEqual(s.fake.calls.cities.at(-1), { stateId: 2, q: '', limit: 50 })
  })

  it('clearing the state clears the whole place and switches City off again', async () => {
    const s = await open({ initial: { stateId: 1, cityId: 11, state: 'Gujarat', city: 'Ahmedabad' } })
    await s.k.click(s.k.one('button[aria-label="Clear State"]')!)
    await s.k.tick(30)
    assert.deepEqual(s.latest.place, emptyPlace())
    assert.equal(s.trigger('geo-city')?.disabled, true)
  })
})

describe('the place picker: a place the lists do not hold', () => {
  afterEach(disposeAll)

  it('"Other / not in the list" on State opens a box for the words; the ids go and the words stay', async () => {
    const s = await open({ initial: { stateId: 1, cityId: 11, state: 'Gujarat', city: 'Ahmedabad' } })
    await s.choose('geo-state', 'Other / not in the list')
    const box = s.text('geo-state-text')
    assert.ok(box, 'a box for the typed state is drawn')
    assert.deepEqual(s.latest.place, { stateId: null, cityId: null, state: '', city: '' })
    await s.type(box, 'Atlantis')
    assert.deepEqual(s.latest.place, { stateId: null, cityId: null, state: 'Atlantis', city: '' })
    assert.deepEqual(placeIds(s.latest.place), {}, 'a typed place sends no ids')
    assert.ok(s.text('geo-city-text'), 'under a typed state the city is typed too')
    await s.type(s.text('geo-city-text')!, 'Poseidonis')
    assert.deepEqual(s.latest.place, { stateId: null, cityId: null, state: 'Atlantis', city: 'Poseidonis' })
  })

  it('"Other / not in the list" on City keeps the state\'s id and opens a box for the city\'s words', async () => {
    const s = await open({ initial: { stateId: 1, state: 'Gujarat' } })
    await s.choose('geo-city', 'Other / not in the list')
    await s.type(s.text('geo-city-text')!, 'Gandhidham')
    assert.deepEqual(s.latest.place, { stateId: 1, cityId: null, state: 'Gujarat', city: 'Gandhidham' })
    assert.deepEqual(placeIds(s.latest.place), { stateId: 1, cityId: null })
  })

  it('an older record that has words and no ids shows its words in the box, untouched, and reports nothing until changed', async () => {
    const s = await open({ initial: { state: 'Gujrat', city: 'Ahmdabad' } })
    assert.equal(s.text('geo-state-text')?.value, 'Gujrat')
    assert.equal(s.text('geo-city-text')?.value, 'Ahmdabad')
    assert.equal(s.history.length, 0, 'nothing was reported')
  })

  it('Enter in a typed box never submits a surrounding form', async () => {
    const s = await open({ initial: { state: 'Gujrat' } })
    const delivered = await s.k.press('Enter', s.text('geo-state-text')!)
    assert.equal(delivered, false, 'the key was handled')
  })

  it('another country: its states are listed, and with no city list in the data the city is typed', async () => {
    const s = await open({ country: 'US' })
    assert.deepEqual(s.fake.calls.states, [{ country: 'US', zone: null }])
    await s.choose('geo-state', 'Oregon')
    assert.deepEqual(s.latest.place, { stateId: 60, cityId: null, state: 'Oregon', city: '' })
    assert.ok(s.text('geo-city-text'), 'a plain box for the city')
    absent(s.trigger('geo-city'), 'no City list for a state with no cities in the data')
    await s.type(s.text('geo-city-text')!, 'Salem')
    assert.deepEqual(s.latest.place, { stateId: 60, cityId: null, state: 'Oregon', city: 'Salem' })
  })
})

describe('the place picker: when the lists are not there', () => {
  afterEach(disposeAll)

  it('the server is not set up: the screen\'s own plain boxes are drawn, no credit, no error', async () => {
    const s = await open({ available: false, fallback: true })
    assert.ok(s.k.one('[data-fallback]'), 'the fallback is drawn')
    assert.equal(s.k.all('[data-geo-credit]').length, 0)
    assert.equal(s.k.all('[role="alert"]').length, 0, 'not an error: the data is just not set up yet')
    absent(s.trigger('geo-state'), 'no State list')
  })

  it('with no fallback given, two plain boxes carry the words', async () => {
    const s = await open({ available: false })
    await s.type(s.text('geo-state-text')!, 'Gujarat')
    await s.type(s.text('geo-city-text')!, 'Surat')
    assert.deepEqual(s.latest.place, { stateId: null, cityId: null, state: 'Gujarat', city: 'Surat' })
  })

  it('a failed read says so, offers Try again, keeps the plain boxes, and is NOT remembered: trying again loads the lists', async () => {
    let fail = true
    const s = await open({ fallback: true, overrides: { states: async () => { if (fail) throw new Error('offline'); return { data: [{ id: 1, code: 'GJ', name: 'Gujarat', kind: 'state', zone: 'west', zone_name: 'West' }], available: true, total: 1, truncated: false } } } })
    assert.ok(s.k.one('[data-fallback]'))
    const alert = s.k.one('[role="alert"]')
    assert.ok(alert)
    says(alert.textContent, 'The list of places could not be loaded.')
    fail = false
    await s.k.click(s.k.withText('Try again')!)
    await s.k.tick(30)
    assert.equal(s.k.one('[data-geo-place]')?.getAttribute('data-geo-place'), 'ready')
    assert.ok(s.trigger('geo-state'))
  })
})

describe('the place picker: keyboard and screen reader', () => {
  afterEach(disposeAll)

  it('works from the keyboard: Down opens the list, typing narrows it, Down and Enter choose, Escape closes', async () => {
    const s = await open()
    const state = s.trigger('geo-state')!
    await s.k.press('ArrowDown', state)
    await s.k.tick(20)
    assert.equal(state.getAttribute('aria-expanded'), 'true')
    const search = s.k.one('input[role="searchbox"]') as HTMLInputElement
    assert.equal(s.k.w.document.activeElement, search, 'focus moved into the search box')
    await s.k.press('ArrowDown', search)
    await s.k.press('Enter', search)
    await s.k.tick(20)
    assert.deepEqual(s.latest.place, { stateId: 2, cityId: null, state: 'Maharashtra', city: '' }, 'the second state was chosen')
    assert.equal(s.k.w.document.activeElement, state, 'focus came back to the State box')
    await s.k.press('ArrowDown', state)
    await s.k.press('Escape', s.k.one('input[role="searchbox"]')!)
    await s.k.tick(20)
    assert.equal(state.getAttribute('aria-expanded'), 'false')
  })

  it('names every control (label, role, relationships): no accessibility violation, ready or switched off', async () => {
    const s = await open()
    assert.deepEqual(await axeViolations(s.k.one('[data-geo-place]')!), [])
    await s.openList('geo-state')
    assert.deepEqual(await axeViolations(s.k.one('[data-geo-place]')!), [])
  })

  it('the switched-off City list is described by its reason', async () => {
    const s = await open()
    const city = s.trigger('geo-city')!
    const noteId = city.getAttribute('aria-describedby')
    assert.ok(noteId, 'the box points at its reason')
    says(s.k.w.document.getElementById(noteId)?.textContent, 'Choose a state first.')
  })
})
