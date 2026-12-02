import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readListQuery, writeListQuery, type ListQueryConfig } from '../../components/shared/scaffolds/list-query'
import {
  changeGeo, chooseCity, chooseGeo, chooseState, cityEnabled, emptyGeoFilter, emptyPlace, GEO_FILTER_SPECS, geoActive, geoChoices, geoFilterFromParams, geoFilterFromRecord, geoFilterToRecord, geoKey,
  geoRequest, geoSelectValue, MANY, optionText, parseGeoList, pickGeoFacets, placeIds, placeLabel, placeOf, readGeoFacets, rememberGeoNames, typeCity, typeState, UNAVAILABLE_FACETS,
  type GeoFacets, type GeoFilter,
} from './geo-model'
import { facetsOf, keep, PLACE_ROWS, wireFacets } from './geo-fixtures'

const filter = (over: Partial<GeoFilter> = {}): GeoFilter => ({ ...emptyGeoFilter(), ...over })
const labels = (level: 'zone' | 'state' | 'city', facets: GeoFacets | null, f: GeoFilter) => geoChoices(level, facets, f).map((c) => c.label)

describe('geo model: reading and writing the three filters', () => {
  it('reads a comma list, keeps only values a select could have offered, drops blanks and repeats', () => {
    assert.deepEqual(parseGeoList('zone', 'north, SOUTH ,,north,north_east,none'), ['north', 'south', 'north_east', 'none'])
    assert.deepEqual(parseGeoList('state', '12,40,abc,0,-3,12.5,none,12'), ['12', '40', 'none'])
    assert.deepEqual(parseGeoList('city', null), [])
    assert.deepEqual(parseGeoList('zone', '<script>,north;drop'), [], 'a stale or hostile value is no filter, not an error')
    assert.equal(parseGeoList('state', Array.from({ length: 200 }, (_, i) => i + 1).join(',')).length, 40, 'an absurdly long list is cut')
  })

  it('round-trips through a list screen\'s address: what is written is what is read back', () => {
    const config: ListQueryConfig = { filters: { ...GEO_FILTER_SPECS } }
    const chosen = filter({ zone: ['west'], state: ['1', 'none'], city: ['11'] })
    const url = writeListQuery(new URLSearchParams('tab=x'), { q: '', sort: '', dir: 'asc', page: 1, filters: geoFilterToRecord(chosen) }, config)
    assert.equal(url.get('zone'), 'west')
    assert.equal(url.get('state'), '1,none')
    assert.equal(url.get('city'), '11')
    assert.equal(url.get('tab'), 'x', 'the address keeps what it does not own')
    assert.deepEqual(geoFilterFromRecord(readListQuery(url, config).filters), chosen)
    assert.deepEqual(geoFilterFromParams(url), chosen, 'a screen that reads the address directly gets the same filter')
  })

  it('leaves a level out of the address when it is not set, so the default view has a clean address', () => {
    const config: ListQueryConfig = { filters: { ...GEO_FILTER_SPECS } }
    const url = writeListQuery(new URLSearchParams(), { q: '', sort: '', dir: 'asc', page: 1, filters: geoFilterToRecord(filter({ state: ['2'] })) }, config)
    assert.equal(url.toString(), 'state=2')
    assert.equal(writeListQuery(new URLSearchParams(), { q: '', sort: '', dir: 'asc', page: 1, filters: geoFilterToRecord(emptyGeoFilter()) }, config).toString(), '')
  })

  it('a city with no real state is dropped (it would mean nothing), and the same when the state is only Not recorded', () => {
    assert.deepEqual(geoFilterFromRecord({ city: '11' }).city, [])
    assert.deepEqual(geoFilterFromRecord({ state: 'none', city: '11' }).city, [])
    assert.deepEqual(geoFilterFromRecord({ state: '1', city: '11' }).city, ['11'])
    assert.equal(geoFilterToRecord(filter({ city: ['11'] })).city, '', 'and it is not written either')
  })

  it('builds the request: only the levels that are set, as comma lists, and always geo_facets=1 so the options come back with the rows', () => {
    assert.deepEqual(geoRequest(emptyGeoFilter()), { geo_facets: '1' })
    assert.deepEqual(geoRequest(filter({ zone: ['north', 'south'], state: ['12', '40'], city: ['345'] })), { zone: 'north,south', state: '12,40', city: '345', geo_facets: '1' })
    assert.deepEqual(geoRequest(filter({ state: ['none'] })), { state: 'none', geo_facets: '1' }, 'none is sent as it is')
    assert.deepEqual(geoRequest(filter({ state: ['1'] }), { facets: false }), { state: '1' })
  })

  it('knows when a filter is on, and two filters have the same key exactly when they pick the same', () => {
    assert.equal(geoActive(emptyGeoFilter()), false)
    assert.equal(geoActive(filter({ zone: ['none'] })), true)
    assert.equal(geoKey(filter({ state: ['1'] })), geoKey(filter({ state: ['1'] })))
    assert.notEqual(geoKey(filter({ state: ['1'] })), geoKey(filter({ city: ['1'] })), 'the same value under another level is another filter')
  })
})

describe('geo model: the cascade', () => {
  it('choosing another region clears the state and the city under it', () => {
    const next = changeGeo(filter({ zone: ['west'], state: ['1'], city: ['11'] }), { zone: ['south'] })
    assert.deepEqual(next, filter({ zone: ['south'] }))
  })

  it('clearing the region clears the state and the city too', () => {
    assert.deepEqual(changeGeo(filter({ zone: ['west'], state: ['1'], city: ['11'] }), { zone: [] }), emptyGeoFilter())
  })

  it('choosing another state clears the city, and clearing the state clears it too, but the region stays', () => {
    const start = filter({ zone: ['west'], state: ['1'], city: ['11'] })
    assert.deepEqual(changeGeo(start, { state: ['2'] }), filter({ zone: ['west'], state: ['2'] }))
    assert.deepEqual(changeGeo(start, { state: [] }), filter({ zone: ['west'] }))
  })

  it('choosing a city changes nothing above it', () => {
    assert.deepEqual(changeGeo(filter({ zone: ['west'], state: ['1'] }), { city: ['12'] }), filter({ zone: ['west'], state: ['1'], city: ['12'] }))
  })

  it('setting a level to what it already was keeps the levels under it', () => {
    const start = filter({ zone: ['west'], state: ['1'], city: ['11'] })
    assert.deepEqual(changeGeo(start, { zone: ['west'] }), start)
    assert.deepEqual(changeGeo(start, { state: ['1'] }), start)
  })

  it('a patch that names a lower level itself is taken as it is', () => {
    assert.deepEqual(changeGeo(filter({ zone: ['west'], state: ['1'] }), { zone: ['south'], state: ['3'] }), filter({ zone: ['south'], state: ['3'] }))
  })

  it('the select reports one value: "" clears the level, a value sets it, and the "several" entry changes nothing', () => {
    const start = filter({ zone: ['west'], state: ['1'], city: ['11'] })
    assert.deepEqual(chooseGeo(start, 'state', ''), filter({ zone: ['west'] }))
    assert.deepEqual(chooseGeo(start, 'zone', 'north'), filter({ zone: ['north'] }))
    assert.equal(chooseGeo(start, 'zone', MANY), start)
  })

  it('the City select is on only under a real state: not with none, and not with nothing', () => {
    assert.equal(cityEnabled(emptyGeoFilter()), false)
    assert.equal(cityEnabled(filter({ state: ['none'] })), false)
    assert.equal(cityEnabled(filter({ state: ['1'] })), true)
    assert.equal(cityEnabled(filter({ state: ['none', '1'] })), true)
  })
})

describe('geo model: the options of a select', () => {
  const facets = facetsOf(PLACE_ROWS, emptyGeoFilter())

  it('words each option as "Label (count)", All first and Not recorded last, in the server\'s order', () => {
    assert.deepEqual(labels('zone', facets, emptyGeoFilter()), ['All regions', 'North (1)', 'West (8)', 'South (2)', 'Not recorded (2)'])
    assert.deepEqual(labels('state', facets, emptyGeoFilter()), ['All states', 'Delhi (1)', 'Gujarat (5)', 'Karnataka (2)', 'Maharashtra (3)', 'Not recorded (2)'])
    assert.equal(optionText('Gujarat', 5), 'Gujarat (5)')
  })

  it('lists no cities until a state is chosen, then the state\'s cities most records first, with no city as Not recorded', () => {
    assert.deepEqual(labels('city', facets, emptyGeoFilter()), ['All cities'])
    const chosen = filter({ state: ['1'] })
    assert.deepEqual(labels('city', facetsOf(PLACE_ROWS, chosen), chosen), ['All cities', 'Ahmedabad (2)', 'Surat (1)', 'Not recorded (2)'])
  })

  it('keeps a chosen value the counts no longer list, with its name and 0, so it can be seen and undone', () => {
    const f = filter({ state: ['1'] })
    const names = rememberGeoNames(new Map(), facets)
    const without = { ...facets, states: facets.states.filter((s) => s.value !== '1') }
    assert.deepEqual(geoChoices('state', without, f, names).map((c) => c.label), ['All states', 'Delhi (1)', 'Karnataka (2)', 'Maharashtra (3)', 'Gujarat (0)', 'Not recorded (2)'])
    assert.ok(geoChoices('state', null, f).some((c) => c.value === '1'), 'with no facets at all the chosen value is still shown')
  })

  it('shows several chosen values as one entry, and the select value says so', () => {
    const f = filter({ state: ['1', '2'] })
    assert.equal(geoSelectValue(f, 'state'), MANY)
    assert.ok(geoChoices('state', facets, f).some((c) => c.value === MANY && c.label === '2 states selected'))
    assert.equal(geoSelectValue(filter({ zone: ['west'] }), 'zone'), 'west')
    assert.equal(geoSelectValue(emptyGeoFilter(), 'zone'), '')
  })

  it('Not recorded chosen but not listed stays selectable (with 0)', () => {
    assert.ok(geoChoices('zone', { ...facets, zones: [] }, filter({ zone: ['none'] })).some((c) => c.value === 'none' && c.label === 'Not recorded (0)'))
  })

  it('HONEST: choosing any option with its parents kept gives exactly the count it showed, for every option of every level', () => {
    // Walk the cascade: every zone, then every state under no zone, every state under each zone, every city under each state.
    const total = (f: GeoFilter) => keep(PLACE_ROWS, f).length
    let checked = 0
    for (const zone of facets.zones) { assert.equal(total(filter({ zone: [zone.value] })), zone.count, `zone ${zone.value}`); checked++ }
    for (const state of facets.states) { assert.equal(total(filter({ state: [state.value] })), state.count, `state ${state.value}`); checked++ }
    for (const zone of facets.zones.filter((z) => z.value !== 'none')) {
      const underZone = facetsOf(PLACE_ROWS, filter({ zone: [zone.value] }))
      for (const state of underZone.states) { assert.equal(total(filter({ zone: [zone.value], state: [state.value] })), state.count, `${zone.value}/${state.value}`); checked++ }
    }
    for (const state of facets.states.filter((s) => s.value !== 'none')) {
      const underState = facetsOf(PLACE_ROWS, filter({ state: [state.value] }))
      for (const city of underState.cities) { assert.equal(total(filter({ state: [state.value], city: [city.value] })), city.count, `${state.value}/${city.value}`); checked++ }
    }
    assert.ok(checked >= 20, `${checked} options were checked`)
  })
})

describe('geo model: reading what the server sent', () => {
  it('reads geo_facets in the wire shape, with a state\'s zone, a city\'s state and the cut flag', () => {
    const wire = wireFacets({ ...facetsOf(PLACE_ROWS, filter({ state: ['1'] })), citiesTruncated: true })
    const read = readGeoFacets(wire)
    assert.ok(read && read.available)
    assert.equal(read.citiesTruncated, true)
    assert.deepEqual(read.states.find((s) => s.value === '1'), { value: '1', label: 'Gujarat', count: 5, zone: 'west' })
    assert.deepEqual(read.cities.find((c) => c.value === '11'), { value: '11', label: 'Ahmedabad', count: 2, state: '1' })
  })

  it('available:false is the unavailable answer (no bar), and anything that is not an answer is null (no bar either)', () => {
    assert.equal(readGeoFacets({ available: false, zones: [], states: [], cities: [], cities_truncated: false, selected: [] }), UNAVAILABLE_FACETS)
    for (const nothing of [null, undefined, 'x', 3, [], {}, { zones: [] }]) assert.equal(readGeoFacets(nothing), null)
  })

  it('finds geo_facets beside data (a list) or inside data (the Messages queue), and nowhere else', () => {
    const wire = wireFacets(facetsOf(PLACE_ROWS, emptyGeoFilter()))
    assert.ok(pickGeoFacets({ status: 1, data: [], geo_facets: wire })?.available)
    assert.ok(pickGeoFacets({ status: 1, data: { rows: [], geo_facets: wire } })?.available)
    assert.equal(pickGeoFacets({ status: 1, data: [] }), null, 'a server that does not know the filters sends none')
    assert.equal(pickGeoFacets(null), null)
  })

  it('skips an option that is not a value, and reads a missing count as 0', () => {
    const read = readGeoFacets({ available: true, zones: [{ value: 'west', label: 'West' }, { label: 'no value' }, 'junk'], states: [], cities: [] })
    assert.deepEqual(read?.zones, [{ value: 'west', label: 'West', count: 0 }])
  })
})

describe('geo model: the place of a form', () => {
  it('a chosen state carries its id and name and clears the city; a chosen city keeps the state', () => {
    const state = chooseState({ id: 1, name: 'Gujarat' })
    assert.deepEqual(state, { stateId: 1, cityId: null, state: 'Gujarat', city: '' })
    assert.deepEqual(chooseCity(state, { id: 11, name: 'Ahmedabad' }), { stateId: 1, cityId: 11, state: 'Gujarat', city: 'Ahmedabad' })
    assert.deepEqual(chooseCity(chooseCity(state, { id: 11, name: 'Ahmedabad' }), null), state)
    assert.deepEqual(chooseState(null), emptyPlace())
    assert.deepEqual(chooseState({ id: 2, name: 'Maharashtra' }), { stateId: 2, cityId: null, state: 'Maharashtra', city: '' }, 'another state does not keep the old state\'s city')
  })

  it('typed words drop the ids (they would point at another place) and keep the words', () => {
    const chosen = chooseCity(chooseState({ id: 1, name: 'Gujarat' }), { id: 11, name: 'Ahmedabad' })
    assert.deepEqual(typeState(chosen, 'Gujrat'), { stateId: null, cityId: null, state: 'Gujrat', city: 'Ahmedabad' })
    assert.deepEqual(typeCity(chosen, 'Gandhidham'), { stateId: 1, cityId: null, state: 'Gujarat', city: 'Gandhidham' })
  })

  it('only a place chosen from the lists sends ids; a typed or cleared place sends words alone, so the server re-reads them', () => {
    assert.deepEqual(placeIds(chooseCity(chooseState({ id: 1, name: 'Gujarat' }), { id: 11, name: 'Ahmedabad' })), { stateId: 1, cityId: 11 })
    assert.deepEqual(placeIds(chooseState({ id: 1, name: 'Gujarat' })), { stateId: 1, cityId: null }, 'a state with no city clears the old city')
    assert.deepEqual(placeIds(typeCity(chooseState({ id: 1, name: 'Gujarat' }), 'Gandhidham')), { stateId: 1, cityId: null })
    assert.deepEqual(placeIds(typeState(emptyPlace(), 'Atlantis')), {})
    assert.deepEqual(placeIds(emptyPlace()), {})
  })

  it('reads a record\'s place (ids as numbers or digit strings, words as they are) and words it smallest first', () => {
    assert.deepEqual(placeOf({ stateId: '12', cityId: 7, state: 'Gujarat', city: null }), { stateId: 12, cityId: 7, state: 'Gujarat', city: '' })
    assert.deepEqual(placeOf({ stateId: 0, cityId: 'x' }), emptyPlace())
    assert.equal(placeLabel({ state: 'Gujarat', city: 'Surat' }), 'Surat, Gujarat')
    assert.equal(placeLabel({ state: 'Gujarat', city: ' ' }), 'Gujarat')
  })
})
