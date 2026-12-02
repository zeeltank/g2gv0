import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { createGeoLoader, geoService, type GeoApi } from '../../services/geo/geo'
import { fakeGeoApi } from './geo-fixtures'

/**
 * The place API: the real requests it sends (a mutation of a parameter name would leave every screen test green while the server ignored the place), what it makes of the answers, and what the
 * session remembers. No request leaves the process: `fetch` is replaced for each test.
 */

const restore: Array<() => void> = []
afterEach(() => { for (const fn of restore.splice(0)) fn() })

function fakeFetch(answer: (url: URL) => unknown) {
  const urls: URL[] = []
  const headers: Array<Record<string, string>> = []
  const original = globalThis.fetch
  globalThis.fetch = (async (url: unknown, init?: { headers?: Record<string, string> }) => {
    const parsed = new URL(String(url), 'http://localhost')
    urls.push(parsed)
    headers.push(init?.headers ?? {})
    return new Response(JSON.stringify(answer(parsed)), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch
  restore.push(() => { globalThis.fetch = original })
  return { urls, headers }
}

describe('the place API: the real requests', () => {
  it('asks for the zones, the states of a country (and of one zone) and the cities of a state under the names the server reads', async () => {
    const sent = fakeFetch(() => ({ status: 1, data: [], meta: { available: true } }))
    await geoService.zones()
    await geoService.states('in')
    await geoService.states('IN', 'north_east')
    await geoService.cities(12, ' ahm ', 30)
    await geoService.cities(12)
    assert.deepEqual(sent.urls.map((u) => u.pathname.replace(/^.*\/geo/, '/geo')), ['/geo/zones', '/geo/states', '/geo/states', '/geo/cities', '/geo/cities'])
    assert.equal(sent.urls[1].searchParams.get('country'), 'IN', 'the country code is upper-cased')
    assert.equal(sent.urls[1].searchParams.get('zone'), null, 'no zone is sent when none is asked for')
    assert.equal(sent.urls[2].searchParams.get('zone'), 'north_east')
    assert.equal(sent.urls[3].searchParams.get('state_id'), '12')
    assert.equal(sent.urls[3].searchParams.get('q'), 'ahm', 'the search text is trimmed')
    assert.equal(sent.urls[3].searchParams.get('limit'), '30')
    assert.equal(sent.urls[4].searchParams.get('q'), null, 'no empty search is sent')
    assert.equal(sent.urls[4].searchParams.get('limit'), '50', 'a page of 50 unless asked otherwise')
  })

  it('reads the answer: the rows, whether the server is set up, and how many cities there are and whether the list was cut', async () => {
    fakeFetch(() => ({ status: 1, data: [{ id: 11, name: 'Ahmedabad', source_id: 101 }], meta: { available: true, total: 57, truncated: true } }))
    const answer = await geoService.cities(1)
    assert.deepEqual(answer, { data: [{ id: 11, name: 'Ahmedabad', source_id: 101 }], available: true, total: 57, truncated: true })
  })

  it('an answer with no meta (an older server) or meta.available false is "not available", never a list to show', async () => {
    fakeFetch(() => ({ status: 1, data: [{ code: 'north', name: 'North' }] }))
    assert.equal((await geoService.zones()).available, false)
    fakeFetch(() => ({ status: 1, data: [], meta: { available: false } }))
    assert.equal((await geoService.states('IN')).available, false)
  })
})

describe('the place API: what a session remembers', () => {
  it('asks once for the same thing, and the second caller gets the first one\'s answer', async () => {
    const { api, calls } = fakeGeoApi()
    const loader = createGeoLoader(api)
    const [a, b] = await Promise.all([loader.states('IN'), loader.states('IN')])
    assert.equal(a, b, 'two callers at once share one answer')
    await loader.states('in')
    await loader.zones()
    await loader.zones()
    await loader.cities(1, 'Ahm')
    await loader.cities(1, '  ahm ')
    assert.equal(calls.states.length, 1, 'states of India were asked for once')
    assert.equal(calls.zones, 1)
    assert.equal(calls.cities.length, 1, 'the same search in other letters is the same search')
    assert.equal(loader.requests, 3)
  })

  it('asks again for another country, another zone, another state or another search', async () => {
    const { api, calls } = fakeGeoApi()
    const loader = createGeoLoader(api)
    await loader.states('IN'); await loader.states('US'); await loader.states('IN', 'west')
    await loader.cities(1, ''); await loader.cities(2, ''); await loader.cities(1, 'su')
    assert.equal(calls.states.length, 3)
    assert.equal(calls.cities.length, 3)
  })

  it('NEVER remembers a failure: the next call asks again and can succeed', async () => {
    let fail = true
    const { api, calls } = fakeGeoApi({ overrides: { states: async () => { if (fail) throw new Error('offline'); return { data: [], available: true, total: 0, truncated: false } } } })
    const loader = createGeoLoader(api)
    await assert.rejects(loader.states('IN'), /offline/)
    fail = false
    const answer = await loader.states('IN')
    assert.equal(answer.available, true)
    assert.equal(calls.states.length, 2, 'the failure was not cached')
  })

  it('does not remember "not set up" either (the server may be set up after the next deploy), but does remember a real answer', async () => {
    const off = fakeGeoApi({ available: false })
    const offLoader = createGeoLoader(off.api)
    await offLoader.zones(); await offLoader.zones()
    assert.equal(off.calls.zones, 2, 'asked again, since the answer was "not available"')
    const on = fakeGeoApi()
    const onLoader = createGeoLoader(on.api)
    await onLoader.zones(); await onLoader.zones()
    assert.equal(on.calls.zones, 1)
  })

  it('a loader is only the shape of the API, so a test can hand it any fake', async () => {
    const api: GeoApi = { zones: async () => ({ data: [{ code: 'x', name: 'X' }], available: true, total: 1, truncated: false }), states: async () => { throw new Error('unused') }, cities: async () => { throw new Error('unused') } }
    assert.equal((await createGeoLoader(api).zones()).data[0].code, 'x')
  })
})
