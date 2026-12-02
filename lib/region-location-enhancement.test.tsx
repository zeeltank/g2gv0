import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { RegionSelector } from '../components/domain/signals/region-selector'
import {
  DEFAULT_COUNTRY,
  DEFAULT_REGIONS,
  getAvailableCountries,
  getAvailableStates,
  getAvailableCities,
  loadSavedRegions,
  readSavedRegion,
  REGIONS_STORAGE_KEY,
} from './location-repository'
import { addSelection, emptyDraft, MAX_REGIONS, placeDisplay, regionDisplayShort, regionLabel, regionsPayload, type RegionSelection } from './region-scope'

const root = join(__dirname, '..')
const read = (p: string) => readFileSync(join(root, p), 'utf8')

// REPLACED ON PURPOSE (2 Dec 2026, GEO-CONTRACT 9.2). Until today tests 3 and 4 pinned "State and City are plain text boxes and nothing is ever loaded for them" and test 5 pinned the trigger word
// "India". Region > State > City are lists now, where the place data is set up (the behaviour is exercised against the real component in location-picker.test.tsx); the plain boxes remain where it is
// not, and for a country the data has no states for.
describe('G2G Region Filter & Location Management Enhancement', () => {
  it('1. Default Country = India: India is preselected by default', () => {
    assert.equal(DEFAULT_COUNTRY, 'India')
    assert.deepEqual(DEFAULT_REGIONS, [{ country: 'India' }])

    // Initial load returns India
    const loaded = loadSavedRegions()
    assert.deepEqual(loaded, [{ country: 'India' }])

    // Company Opportunities initializes with DEFAULT_REGIONS (India)
    const screenSrc = read('components/domain/signals/company-opportunities.tsx')
    assert.match(screenSrc, /useState<RegionSelection\[\]>\(DEFAULT_REGIONS\)/)
    assert.match(screenSrc, /persistSavedRegions\(next\)/)
  })

  it('2. Country Selection: the selector uses the full searchable country list from the location service, not a short built-in one', () => {
    const selectorSrc = read('components/domain/signals/region-selector.tsx')
    assert.match(selectorSrc, /<LocationPicker /)
    assert.doesNotMatch(selectorSrc, /getAvailableCountries|<select/, 'no short built-in list and no native dropdown in the selector')
    const pickerSrc = read('components/domain/signals/location-picker.tsx')
    assert.match(pickerSrc, /loader\.countries\(\)/)
    assert.match(pickerSrc, /label="Country"\s+required/)
    // behaviour (search, India first, Singapore found) is exercised against the real component in location-picker.test.tsx
    assert.ok(getAvailableCountries().length > 150, 'the older client-side helper is untouched')
  })

  it('3. Region and State are searchable lists of the place data (the states of the country, narrowed by the region); the plain text box stays only as the fallback', () => {
    const pickerSrc = read('components/domain/signals/location-picker.tsx')
    assert.match(pickerSrc, /id="region-zone"\s+label="Region"/)
    assert.match(pickerSrc, /id="region-state"\s+label="State \/ Province \/ Region"/)
    assert.match(pickerSrc, /geo\.states\(code, zone \|\| null\)/, 'the states of the country, with the region when one is chosen')
    assert.match(pickerSrc, /placeholder="Enter state \/ province"/, 'the text box of old is the fallback')
    assert.doesNotMatch(pickerSrc, /<datalist/)
    assert.doesNotMatch(pickerSrc, /getAvailableStates/, 'no built-in state list')
    assert.ok(getAvailableStates('India').includes('Gujarat'), 'the older client-side helper is untouched')
  })

  it('4. City is searched on the server under the chosen state (India), typed elsewhere, and off until a state is chosen', () => {
    const pickerSrc = read('components/domain/signals/location-picker.tsx')
    assert.match(pickerSrc, /useGeoCities\(geo, india && chosen \? chosen\.id : null\)/)
    assert.match(pickerSrc, /disabled=\{disabled \|\| !chosen\}\s+disabledNote="Choose a state first\."/)
    assert.match(pickerSrc, /placeholder="Enter city"/, 'the typed box remains for other countries and the fallback')
    assert.doesNotMatch(pickerSrc, /getAvailableCities/)
    assert.ok(getAvailableCities('India', 'Gujarat').includes('Surat'), 'the older client-side helper is untouched')
  })

  it('5. Add Region Behavior: the trigger shows the India default as "India - all states", and the form has an Add Location section', () => {
    const html = renderToStaticMarkup(createElement(RegionSelector, { value: [{ country: 'India' }], onChange: () => {}, draft: emptyDraft() }))
    assert.match(html, /<span class="truncate">India - all states<\/span>/)

    const selectorSrc = read('components/domain/signals/region-selector.tsx')
    assert.match(selectorSrc, /India Selected by Default/)
    assert.match(selectorSrc, /Active Locations/)
  })

  it('6. Changing the country drops what was chosen from the lists and keeps what was typed', () => {
    const pickerSrc = read('components/domain/signals/location-picker.tsx')
    assert.match(pickerSrc, /const typedOnly = draft\.stateId === undefined && !draft\.zone/)
    assert.match(pickerSrc, /\{ country: chosen\.name, state: draft\.state, city: draft\.city, countryCode: chosen\.code \}/)
    assert.match(pickerSrc, /\{ country: chosen\.name, state: '', city: '', countryCode: chosen\.code \}/)
    // the behaviour itself is exercised in location-picker.test.tsx
  })

  it('7. A whole zone is one place of the five, is worded as a zone, and is told from India as a whole', () => {
    let list: RegionSelection[] = []
    for (const state of ['Gujarat', 'Kerala', 'Goa', 'Assam']) list = addSelection(list, { country: 'India', state }).list
    const withZone = addSelection(list, { country: 'India', zone: 'west', country_code: 'IN' })
    assert.deepEqual(withZone.problems, [])
    assert.equal(withZone.list.length, 5, 'four states and a zone are five places')
    assert.match(addSelection(withZone.list, { country: 'India', zone: 'south', country_code: 'IN' }).problems[0], /at most 5/, 'the sixth place, a zone too, is refused')
    assert.equal(MAX_REGIONS, 5)
    assert.equal(addSelection(addSelection([], { country: 'India' }).list, { country: 'India', zone: 'west' }).list.length, 2, 'India as a whole and a zone of India are two places')
    assert.equal(addSelection(addSelection([], { country: 'India', zone: 'west' }).list, { country: 'India', zone: 'west' }).list.length, 1, 'the same zone twice is one')
    assert.equal(placeDisplay({ country: 'India', zone: 'north_east' }), 'North-East zone, India')
    assert.equal(placeDisplay({ country: 'India' }), 'India - all states')
    assert.equal(regionDisplayShort([{ country: 'India', zone: 'west' }, { country: 'India', state: 'Goa' }]), 'West zone +1')
    assert.equal(regionLabel([{ country: 'India', zone: 'west' }]), 'West zone, India')
    assert.match(renderToStaticMarkup(createElement(RegionSelector, { value: [{ country: 'India', zone: 'west' }], onChange: () => {}, draft: emptyDraft() })), /West zone/)
  })

  it('8. A zone is refused with anything under it, outside India, or with a made-up code, and is sent as `zone` only', () => {
    assert.match(addSelection([], { country: 'India', zone: 'west', state: 'Gujarat' }).problems[0], /whole zone/)
    assert.match(addSelection([], { country: 'France', zone: 'west' }).problems[0], /India/)
    assert.match(addSelection([], { country: 'India', zone: 'West!' }).problems[0], /region/)
    assert.deepEqual(regionsPayload([{ country: 'India', zone: 'west', country_code: 'IN' }]), { regions: [{ country: 'India', zone: 'west', country_code: 'IN' }] })
    assert.deepEqual(regionsPayload([{ country: 'India', state: 'Goa', zone: 'west' }]), { regions: [{ country: 'India', state: 'Goa' }] }, 'a zone beside a state is not sent: the state is the place')
  })

  it('9. Old saved selections still load exactly as they were saved; a saved zone loads; junk and unknown keys are dropped', () => {
    const old: RegionSelection[] = [{ country: 'India' }, { country: 'India', state: 'Gujarat', city: 'Surat', country_code: 'IN', state_code: 'GJ', city_id: 4209 }]
    for (const place of old) assert.deepEqual(readSavedRegion(JSON.parse(JSON.stringify(place))), place, `${JSON.stringify(place)} is read back unchanged`)
    assert.deepEqual(readSavedRegion({ country: 'India', zone: 'west' }), { country: 'India', zone: 'west' })
    assert.equal(readSavedRegion({ country: 'France', zone: 'west' })?.zone, undefined, 'a zone outside India is not kept')
    assert.equal(readSavedRegion({ country: 'India', state: 'Goa', zone: 'west' })?.zone, undefined, 'nor a zone beside a state')
    assert.deepEqual(readSavedRegion({ country: 'India', state: 'Goa', state_id: 7, stateId: 7, evil: '<script>', city_id: -4 }), { country: 'India', state: 'Goa' }, 'unknown keys and bad ids are dropped')
    for (const junk of [null, 7, 'India', [], {}, { country: '' }, { country: 5 }]) assert.equal(readSavedRegion(junk), null)
  })

  it('10. Saving and loading go through the one storage key, safely: a damaged or unavailable store gives the default, never an error', () => {
    const store = new Map<string, string>()
    const fake = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } }
    Object.assign(globalThis, { window: {}, localStorage: fake })
    try {
      store.set(REGIONS_STORAGE_KEY, JSON.stringify([{ country: 'India', zone: 'west' }, { country: 'India', state: 'Goa' }, 'junk', null]))
      assert.deepEqual(loadSavedRegions(), [{ country: 'India', zone: 'west' }, { country: 'India', state: 'Goa' }], 'the places are read back, the junk is not')
      store.set(REGIONS_STORAGE_KEY, '[]')
      assert.deepEqual(loadSavedRegions(), [], 'All Regions chosen on purpose stays All Regions')
      store.set(REGIONS_STORAGE_KEY, JSON.stringify(['junk', 4]))
      assert.deepEqual(loadSavedRegions(), DEFAULT_REGIONS, 'a saved list with nothing usable is the default')
      store.set(REGIONS_STORAGE_KEY, '{not json')
      assert.deepEqual(loadSavedRegions(), DEFAULT_REGIONS)
      Object.assign(globalThis, { localStorage: { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } } })
      assert.deepEqual(loadSavedRegions(), DEFAULT_REGIONS, 'a blocked store is the default')
    } finally {
      delete (globalThis as { window?: unknown }).window
      delete (globalThis as { localStorage?: unknown }).localStorage
    }
  })
})
