import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { CALL_REASON_MAX, cancelBody, outreachCallsService } from '../../services/signals/outreach-calls'

/**
 * The two real requests the Calls view makes. The screen tests replace this service with a fake, so without this file a misspelt address or parameter would leave every screen test green
 * while the server answered 404. No request leaves the process: `fetch` is replaced for each test.
 */

const restore: Array<() => void> = []
afterEach(() => { for (const fn of restore.splice(0)) fn() })

interface Seen { url: string; method: string; body: unknown }

function fakeFetch(answer: unknown = { status: 1, data: {} }, status = 200) {
  const seen: Seen[] = []
  const original = globalThis.fetch
  globalThis.fetch = (async (url: unknown, init?: { method?: string; body?: string }) => {
    seen.push({ url: String(url), method: init?.method ?? 'GET', body: init?.body ? JSON.parse(init.body) : undefined })
    return new Response(JSON.stringify(answer), { status, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch
  restore.push(() => { globalThis.fetch = original })
  return seen
}

describe('the Calls requests', () => {
  it('asks for the calls of a period with from and to under those names, and reads the answer as it comes', async () => {
    const seen = fakeFetch({ status: 1, data: { calls: [], office: { summary: 'x', source: 'hr', timezone: 'Asia/Kolkata', business_hours: [] }, minutes: 15, earliest_date: '2027-01-04' } })
    const answer = await outreachCallsService.calls({ from: '2027-01-04', to: '2027-01-10' })
    assert.equal(seen.length, 1)
    assert.equal(seen[0].method, 'GET')
    const url = new URL(seen[0].url, 'http://localhost')
    assert.match(url.pathname, /\/signals\/outreach\/calls$/)
    assert.equal(url.searchParams.get('from'), '2027-01-04')
    assert.equal(url.searchParams.get('to'), '2027-01-10')
    assert.equal(answer.status, 1)
    assert.equal(answer.data.earliest_date, '2027-01-04')
  })

  it('cancels one call by its id, with the reason when there is one', async () => {
    const seen = fakeFetch({ status: 1, data: { call: { id: 12, status: 'cancelled' } } })
    const answer = await outreachCallsService.cancelCall(12, 'The exam week moved.')
    assert.equal(seen.length, 1)
    assert.equal(seen[0].method, 'POST')
    assert.match(new URL(seen[0].url, 'http://localhost').pathname, /\/signals\/outreach\/calls\/12\/cancel$/)
    assert.deepEqual(seen[0].body, { reason: 'The exam week moved.' })
    assert.equal(answer.data.call.status, 'cancelled')
  })

  it('sends no reason at all when none was written, and an empty box counts as none', async () => {
    const seen = fakeFetch({ status: 1, data: { call: { id: 12, status: 'cancelled' } } })
    await outreachCallsService.cancelCall(12)
    await outreachCallsService.cancelCall(12, '   \n ')
    assert.deepEqual(seen.map((request) => request.body), [{}, {}])
  })

  it('refuses nothing by itself: a refusal from the server reaches the screen with the server\'s own sentence', async () => {
    fakeFetch({ status: 0, message: 'This call was already cancelled.' }, 422)
    await assert.rejects(() => outreachCallsService.cancelCall(12), (cause: unknown) => (cause as Error).message === 'This call was already cancelled.' && (cause as { status?: number }).status === 422)
  })
})

describe('the cancellation body', () => {
  it('trims the reason and keeps at most the length the server accepts', () => {
    assert.deepEqual(cancelBody('  Moved.  '), { reason: 'Moved.' })
    assert.equal(CALL_REASON_MAX, 200)
    assert.equal(cancelBody('x'.repeat(300)).reason?.length, 200)
    assert.deepEqual(cancelBody(undefined), {})
    assert.deepEqual(cancelBody(''), {})
  })
})
