import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { opportunitiesService, type RegionPlace } from '../../services/signals/opportunities'
import { RunRefusalError } from '../../services/signals/run-refusal'
import { regionSignature } from '../signal-run-view'
import { commitPending, regionsPayload, type RegionSelection } from '../region-scope'
import { describeStartFailure } from './run-failure'

/**
 * What Generate Signals SENDS for a place, and what it says when the server refuses one (GEO-CONTRACT 2.4, settled 2 Dec 2026): the places keep today's shape (names and the dataset's codes), a whole
 * zone of India adds `zone` and nothing else, and our own ids are never in the request. No request leaves the process: `fetch` is replaced.
 */

const CONTEXT = { organizationId: 1, subInstituteId: 1, userId: 2 } as never
const restore: Array<() => void> = []
afterEach(() => { for (const fn of restore.splice(0)) fn() })

function fakeFetch(answer: { status: number; body: unknown }) {
  const calls: Array<{ url: URL; body: Record<string, unknown> | null }> = []
  const original = globalThis.fetch
  globalThis.fetch = (async (url: unknown, init?: { body?: string }) => {
    calls.push({ url: new URL(String(url), 'http://localhost'), body: init?.body ? JSON.parse(init.body) : null })
    return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch
  restore.push(() => { globalThis.fetch = original })
  return calls
}

describe('Generate Signals: the places of a run', () => {
  it('sends a whole zone as {country, zone, country_code} among the other places, unchanged in shape, and no id of ours', async () => {
    const calls = fakeFetch({ status: 200, body: { status: 1, message: 'Research started.', data: { run_id: 7 } } })
    const places: RegionSelection[] = [{ country: 'India', zone: 'west', country_code: 'IN' }, { country: 'India', state: 'Gujarat', city: 'Surat', country_code: 'IN', state_code: 'GJ', city_id: 102 }]
    await opportunitiesService.runResearch(CONTEXT, undefined, 'scholarclone', places, null, 'b2b')
    assert.equal(calls.length, 1)
    assert.match(calls[0].url.pathname, /\/signals\/research\/run$/)
    assert.deepEqual(calls[0].body?.regions, places)
    assert.doesNotMatch(JSON.stringify(calls[0].body), /state_id|stateId|"city_id":(?!102)/, 'none of our ids is in the request')
  })

  it('the pending draft is committed as a zone place only when it names no state or city', () => {
    assert.deepEqual(commitPending([], { country: 'India', state: '', city: '', countryCode: 'IN', zone: 'north_east' }).list, [{ country: 'India', zone: 'north_east', country_code: 'IN' }])
    assert.deepEqual(commitPending([], { country: 'India', state: 'Assam', city: '', countryCode: 'IN', zone: 'north_east', stateCode: 'AS', stateId: 3 }).list, [{ country: 'India', state: 'Assam', country_code: 'IN', state_code: 'AS' }], 'a state decides the place; the zone and our id stay in the browser')
    assert.deepEqual(regionsPayload([{ country: 'India', zone: 'south' }]), { regions: [{ country: 'India', zone: 'south' }] })
  })

  it('the feed and the run-dates asks name a zone place too (regions[0][zone]), so "the whole West zone" is not read as "India"', async () => {
    const calls = fakeFetch({ status: 200, body: { status: 1, data: { dates: [], timezone: 'Asia/Kolkata', product: 'x' } } })
    const places: RegionPlace[] = [{ country: 'India', zone: 'west' }]
    await opportunitiesService.getRunDates(CONTEXT, 'scholarclone', 'b2b', null, places)
    await opportunitiesService.getStatus(CONTEXT, 'scholarclone', 'b2b', null, places)
    await opportunitiesService.list(CONTEXT, { regions: places, geo: { zone: 'west', geo_facets: '1' } })
    for (const call of calls) {
      assert.equal(call.url.searchParams.get('regions[0][country]'), 'India')
      assert.equal(call.url.searchParams.get('regions[0][zone]'), 'west')
    }
    assert.equal(calls[2].url.searchParams.get('zone'), 'west', 'the place FILTER of the list is its own parameter, beside the scope')
    assert.equal(calls[2].url.searchParams.get('geo_facets'), '1')
  })

  it('two zones, and a zone beside India as a whole, are told apart (the signature of the places differs)', () => {
    const sig = (list: RegionSelection[]) => regionSignature(list)
    assert.notEqual(sig([{ country: 'India', zone: 'west' }]), sig([{ country: 'India', zone: 'south' }]))
    assert.notEqual(sig([{ country: 'India', zone: 'west' }]), sig([{ country: 'India' }]))
    assert.equal(sig([{ country: 'India', state: 'Goa' }]), JSON.stringify([['India', 'Goa', null]]), 'a place without a zone is signed exactly as it always was')
  })

  it('the server\'s refusal of a zone (422 invalid_region) reaches the person in the server\'s own words', async () => {
    fakeFetch({ status: 422, body: { status: 0, code: 'invalid_region', message: 'Regions are not set up on this server yet. Choose a state, or leave the place empty.' } })
    let thrown: unknown
    try {
      await opportunitiesService.runResearch(CONTEXT, undefined, 'scholarclone', [{ country: 'India', zone: 'west' }], null, 'b2b')
    } catch (error) { thrown = error }
    assert.ok(thrown instanceof RunRefusalError, 'the refusal keeps its code and message')
    const failure = describeStartFailure(thrown, { productLabel: 'Scholar', subName: null, model: 'b2b' })
    assert.equal(failure.kind, 'rejected')
    assert.equal(failure.message, 'Regions are not set up on this server yet. Choose a state, or leave the place empty.')
  })
})
