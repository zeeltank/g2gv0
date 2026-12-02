import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { axeViolations } from '../agent/a11y'
import { absent, says } from '../agent/assertions'
import { facetsOf, filterOfParams, keep, PLACE_ROWS } from './geo-fixtures'
import { cleanup, openBar } from './geo-test-kit'

/**
 * The place filter bar on a list that keeps its filters in the address: the real bar and the real list query, a stand-in router, and a fixture "server" that filters twelve rows by the request
 * and counts the options like the real one. Positive assertions: the thing IS drawn, the value IS sent, the address IS written.
 *
 *   Gujarat 5 (Ahmedabad 2, Surat 1, no city 2)   Maharashtra 3 (Mumbai 2, Pune 1)   Karnataka 2 (Bengaluru 2)   Delhi 1   no place 2
 */

describe('the place filter bar: what it draws', () => {
  afterEach(cleanup)

  it('draws Region, State and City as three named selects in one named group, each at its "All" word, with City off and saying why', async () => {
    const s = await openBar()
    const group = s.k.one('[role="group"][aria-label="Filter by region, state and city"]')
    assert.ok(group, 'one named group')
    assert.equal(group.querySelectorAll('[role="combobox"]').length, 3)
    assert.deepEqual([s.shown('Region'), s.shown('State'), s.shown('City')], ['All regions', 'All states', 'All cities'])
    const city = s.trigger('City') as HTMLButtonElement
    assert.equal(city.disabled, true, 'City is off until a state is chosen')
    assert.equal(city.getAttribute('aria-label'), 'City, choose a state first', 'and a screen reader is told why')
    says(group.textContent, 'City: choose a state first')
    assert.deepEqual(s.ids().length, 13, 'nothing is narrowed')
    assert.deepEqual(s.last(), { geo_facets: '1' }, 'the first request asks for the options and no place')
  })

  it('lists each option as "Label (count)" with the rows it picks, Not recorded last', async () => {
    const s = await openBar()
    assert.deepEqual(await s.optionsOf('Region'), ['All regions', 'North (1)', 'West (8)', 'South (2)', 'Not recorded (2)'])
    assert.deepEqual(await s.optionsOf('State'), ['All states', 'Delhi (1)', 'Gujarat (5)', 'Karnataka (2)', 'Maharashtra (3)', 'Not recorded (2)'])
  })

  it('draws NOTHING when the server says it cannot filter by place yet, and nothing when it sent no facets at all', async () => {
    for (const facets of ['unavailable', 'none'] as const) {
      const s = await openBar('', { facets })
      absent(s.bar(), `no bar for facets ${facets}`)
      assert.equal(s.k.all('[role="combobox"]').length, 0)
      assert.equal(s.ids().length, 13, 'the list itself is untouched')
      await cleanup()
    }
  })

  it('leaves the Region select out when the data has no regions (a list of places outside India), and keeps State and City', async () => {
    const outside = [{ id: 1, state_id: null, city_id: null }]
    const s = await openBar('', { rows: outside })
    assert.ok(s.trigger('Region'), 'a row with no place still gets a Region select, with Not recorded in it')
    await cleanup()
    const none = await openBar('', { rows: [] })
    absent(none.trigger('Region'), 'no regions to choose from, so no Region select')
    assert.ok(none.trigger('State') && none.trigger('City'))
  })

  it('has no accessibility violation (names, roles, relationships)', async () => {
    const s = await openBar('?state=1')
    const found = await axeViolations(s.bar()!)
    assert.deepEqual(found, [])
  })
})

describe('the place filter bar: choosing narrows the rows, writes the address and sends exactly that', () => {
  afterEach(cleanup)

  it('a region narrows the rows and the state list to its own states, and is written in the address', async () => {
    const s = await openBar()
    await s.pick('Region', 'West (8)')
    assert.deepEqual(s.ids(), [1, 2, 3, 4, 5, 6, 7, 8])
    assert.deepEqual(s.last(), { zone: 'west', geo_facets: '1' })
    assert.equal(s.router.lastSearch(), 'zone=west')
    assert.deepEqual(await s.optionsOf('State'), ['All states', 'Gujarat (5)', 'Maharashtra (3)'], 'only the states of the chosen region are offered')
    assert.equal(s.shown('Region'), 'West (8)')
  })

  it('a state turns City on and lists its cities; a city narrows further', async () => {
    const s = await openBar()
    await s.pick('State', 'Gujarat (5)')
    assert.equal((s.trigger('City') as HTMLButtonElement).disabled, false)
    assert.deepEqual(await s.optionsOf('City'), ['All cities', 'Ahmedabad (2)', 'Surat (1)', 'Not recorded (2)'])
    await s.pick('City', 'Ahmedabad (2)')
    assert.deepEqual(s.ids(), [1, 2])
    assert.deepEqual(s.last(), { state: '1', city: '11', geo_facets: '1' })
    assert.match(s.router.lastSearch(), /(^|&)state=1(&|$)/)
    assert.match(s.router.lastSearch(), /(^|&)city=11(&|$)/)
  })

  it('CASCADE: choosing another region clears the state and the city, in the address and in the request', async () => {
    const s = await openBar()
    await s.pick('Region', 'West (8)')
    await s.pick('State', 'Gujarat (5)')
    await s.pick('City', 'Surat (1)')
    assert.deepEqual(s.last(), { zone: 'west', state: '1', city: '12', geo_facets: '1' })
    await s.pick('Region', 'South (2)')
    assert.deepEqual(s.last(), { zone: 'south', geo_facets: '1' }, 'the state and the city went with the old region')
    assert.equal(s.router.lastSearch(), 'zone=south')
    assert.equal(s.shown('State'), 'All states')
    assert.equal((s.trigger('City') as HTMLButtonElement).disabled, true, 'and City is off again')
    assert.deepEqual(s.ids(), [9, 10])
  })

  it('CASCADE: choosing another state clears the city but keeps the region; clearing the state does the same', async () => {
    const s = await openBar()
    await s.pick('Region', 'West (8)')
    await s.pick('State', 'Gujarat (5)')
    await s.pick('City', 'Ahmedabad (2)')
    await s.pick('State', 'Maharashtra (3)')
    assert.deepEqual(s.last(), { zone: 'west', state: '2', geo_facets: '1' })
    await s.pick('City', 'Mumbai (2)')
    await s.pick('State', 'All states')
    assert.deepEqual(s.last(), { zone: 'west', geo_facets: '1' })
    assert.equal(s.router.lastSearch(), 'zone=west')
  })

  it('NONE: Not recorded picks the rows with no place, is sent as "none", and leaves City off (there is no city without a state)', async () => {
    const s = await openBar()
    await s.pick('State', 'Not recorded (2)')
    assert.deepEqual(s.ids(), [12, 13])
    assert.deepEqual(s.last(), { state: 'none', geo_facets: '1' })
    assert.equal(s.router.lastSearch(), 'state=none')
    assert.equal((s.trigger('City') as HTMLButtonElement).disabled, true)
    await s.pick('State', 'All states')
    await s.pick('Region', 'Not recorded (2)')
    assert.deepEqual(s.last(), { zone: 'none', geo_facets: '1' })
    assert.deepEqual(s.ids(), [12, 13])
  })

  it('NONE under a state: the cities of Gujarat with no city recorded', async () => {
    const s = await openBar()
    await s.pick('State', 'Gujarat (5)')
    await s.pick('City', 'Not recorded (2)')
    assert.deepEqual(s.last(), { state: '1', city: 'none', geo_facets: '1' })
    assert.deepEqual(s.ids(), [4, 5])
  })

  it('setting a select back to its "All" word takes the level out of the address and the request', async () => {
    const s = await openBar()
    await s.pick('State', 'Karnataka (2)')
    assert.equal(s.router.lastSearch(), 'state=3')
    await s.pick('State', 'All states')
    assert.equal(s.router.lastSearch(), '')
    assert.deepEqual(s.last(), { geo_facets: '1' })
    assert.equal(s.ids().length, 13)
  })

  it('HONEST: choosing any State with its Region kept shows exactly the number of rows its option promised', async () => {
    const s = await openBar()
    const states = (await s.optionsOf('State')).filter((w) => /\(\d+\)$/.test(w) && !w.startsWith('All'))
    assert.ok(states.length >= 4)
    for (const word of states) {
      await s.pick('State', word)
      assert.equal(s.ids().length, Number(/\((\d+)\)$/.exec(word)![1]), `${word} promised ${word} rows`)
      await s.pick('State', 'All states')
    }
  })

  it('Clear place shows only while something is chosen, and clears all three levels', async () => {
    const s = await openBar('?zone=west&state=1&city=11', { onClearToo: true })
    assert.ok(s.button('Clear place'), 'the button is there while a place is chosen')
    await s.k.click(s.button('Clear place')!)
    await s.k.tick(30)
    assert.equal(s.router.lastSearch(), '')
    assert.deepEqual(s.last(), { geo_facets: '1' })
    assert.equal(s.button('Clear place'), null, 'and gone again once nothing is chosen')
  })
})

describe('the place filter bar: the address round-trips', () => {
  afterEach(cleanup)

  it('opens on a link that carries a place: the selects show it, the request carries it, the rows are narrowed', async () => {
    const s = await openBar('?zone=west&state=1&city=11')
    assert.deepEqual([s.shown('Region'), s.shown('State'), s.shown('City')], ['West (8)', 'Gujarat (5)', 'Ahmedabad (2)'])
    assert.deepEqual(s.last(), { zone: 'west', state: '1', city: '11', geo_facets: '1' })
    assert.deepEqual(s.ids(), [1, 2])
    assert.deepEqual(filterOfParams(s.last()), { zone: ['west'], state: ['1'], city: ['11'] })
    assert.deepEqual(s.ids(), keep(PLACE_ROWS, filterOfParams(s.last())).map((r) => r.id), 'the rows are what the request means')
    assert.deepEqual(s.router.written, [], 'opening a link does not rewrite the address')
  })

  it('a stale or hostile address is no filter: nothing is sent, nothing breaks', async () => {
    const s = await openBar('?zone=<b>x</b>&state=abc&city=99')
    assert.deepEqual(s.last(), { geo_facets: '1' })
    assert.equal(s.ids().length, 13)
  })

  it('a city in the address with no state is dropped, because it would mean nothing', async () => {
    const s = await openBar('?city=11')
    assert.deepEqual(s.last(), { geo_facets: '1' })
  })

  it('an address with several values shows "N selected" and still sends all of them', async () => {
    const s = await openBar('?state=1,2')
    assert.equal(s.shown('State'), '2 states selected')
    assert.deepEqual(s.last(), { state: '1,2', geo_facets: '1' })
    assert.deepEqual(s.ids(), [1, 2, 3, 4, 5, 6, 7, 8])
  })

  it('a chosen state the counts no longer list is still shown by name with 0, so it can be undone', async () => {
    // Gujarat has no rows once the rows are gone: the server lists nothing for it, the address still says Gujarat.
    const s = await openBar('?state=1', { rows: PLACE_ROWS.filter((r) => r.state_id !== 1) })
    assert.deepEqual(s.ids(), [])
    assert.match(s.shown('State') ?? '', /\(0\)$/)
    const facets = facetsOf(PLACE_ROWS.filter((r) => r.state_id !== 1), { zone: [], state: ['1'], city: [] })
    assert.equal(facets.states.some((o) => o.value === '1'), false)
  })

  it('the filter survives opening and leaving a record (other parameters in the address are kept)', async () => {
    const s = await openBar('?tab=open&state=3')
    await s.pick('State', 'Karnataka (2)')   // no change
    assert.equal(s.shown('State'), 'Karnataka (2)')
    await s.pick('Region', 'South (2)')
    assert.match(s.router.lastSearch(), /(^|&)tab=open(&|$)/, 'the tab stays')
    assert.match(s.router.lastSearch(), /(^|&)zone=south(&|$)/)
  })
})
