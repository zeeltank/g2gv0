import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { w } from '../scaffolds/dom-test-kit'
import { ApiError } from '../../services/core'
import { describeGroupError, groupService, GroupSwitchError } from '../../services/group'

/** The group-of-institutes service: the request each call makes, and what a refusal looks like to the screen. No request leaves the process. */

interface Call { url: URL; init: RequestInit }

const restore: Array<() => void> = []
afterEach(() => { for (const fn of restore.splice(0)) fn() })
beforeEach(() => { w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: 10, user_id: 2 })) })

function fakeFetch(status: number, body: unknown) {
  const calls: Call[] = []
  const original = globalThis.fetch
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    calls.push({ url: new URL(String(input), 'http://test.local'), init: init ?? {} })
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch
  restore.push(() => { globalThis.fetch = original })
  return calls
}

const headersOf = (call: Call) => call.init.headers as Record<string, string>
const jsonBody = (call: Call) => JSON.parse(String(call.init.body))

/** What the server answers a successful switch or return with: a sign-in's body, carrying the new token. */
const signInShape = (message = 'Entered Branch') => ({
  status: 1,
  message,
  data: { id: 99, status: 0 },
  academicTerms: [],
  academicYears: [],
  sessionData: { user_id: 99, sub_institute_id: 21, token: 'branch-token' },
})

describe('the two reads', () => {
  it('/group/me is a GET on the api root carrying the stored token as a Bearer header', async () => {
    const calls = fakeFetch(200, { status: 1, data: { is_group_admin: true, is_inside_branch: false, parent_sub_institute_id: 10, acting_sub_institute_id: null, home_user_id: 2 } })
    const response = await groupService.me()

    assert.equal(calls.length, 1)
    assert.equal(calls[0].init.method, 'GET')
    assert.ok(calls[0].url.pathname.endsWith('/api/group/me'), calls[0].url.pathname)
    assert.equal(headersOf(calls[0]).Authorization, 'Bearer test-token')
    assert.equal(calls[0].init.body, undefined)
    assert.equal(response.data.is_group_admin, true)
  })

  it('/group/institutes is a GET and comes back as the server sent it', async () => {
    const answer = { status: 1, parent: { id: 10, name: 'Parent', short_code: 'P', logo: null, is_parent: true, is_current: true, term_open: true }, current_sub_institute_id: 10, institutes: [{ id: 21, name: 'Branch', short_code: 'B', logo: null, is_parent: false, is_current: false, term_open: false }] }
    const calls = fakeFetch(200, answer)
    const response = await groupService.institutes()

    assert.equal(calls[0].init.method, 'GET')
    assert.ok(calls[0].url.pathname.endsWith('/api/group/institutes'), calls[0].url.pathname)
    assert.deepEqual(response, answer)
  })

  it('/group/overview is a GET on the api root with the Bearer token, and comes back as the server sent it', async () => {
    const answer = { status: 1, data: { as_of: '2026-11-30', parent_sub_institute_id: 10, entities: [], totals: {} } }
    const calls = fakeFetch(200, answer)
    const response = await groupService.overview()

    assert.equal(calls[0].init.method, 'GET')
    assert.ok(calls[0].url.pathname.endsWith('/api/group/overview'), calls[0].url.pathname)
    assert.equal(headersOf(calls[0]).Authorization, 'Bearer test-token')
    assert.deepEqual(response, answer)
  })

  it('/group/overview answers a non-group-admin with a 404 that rejects as an ApiError the page can recognise', async () => {
    fakeFetch(404, { status: 0, message: 'Not found.' })
    await assert.rejects(groupService.overview(), (error: unknown) => error instanceof ApiError && error.status === 404 && describeGroupError(error) === 'Not found.')
  })

  it('a non-group-admin gets a 404 and the call rejects with the server\'s sentence, not null', async () => {
    fakeFetch(404, { status: 0, message: 'Not found.' })
    await assert.rejects(groupService.institutes(), (error: unknown) => error instanceof ApiError && error.status === 404 && error.message === 'Not found.')
  })
})

describe('the two switches', () => {
  it('switchTo POSTs {sub_institute_id, type: API} to the WEB route, with the session cookie', async () => {
    const calls = fakeFetch(200, signInShape())
    const response = await groupService.switchTo(21)

    assert.equal(calls.length, 1)
    assert.equal(calls[0].init.method, 'POST')
    assert.ok(calls[0].url.pathname.endsWith('/group/switch'), calls[0].url.pathname)
    assert.ok(!calls[0].url.pathname.includes('/api/'), 'a web route: no /api prefix')
    assert.deepEqual(jsonBody(calls[0]), { sub_institute_id: 21, type: 'API' })
    assert.equal(calls[0].init.credentials, 'include')
    assert.equal(headersOf(calls[0]).Authorization, 'Bearer test-token')
    assert.equal(response.sessionData?.token, 'branch-token', 'the sign-in-shaped body is handed back for the caller to store')
  })

  it('returnToGroup POSTs {type: API} to the WEB route, with the session cookie', async () => {
    const calls = fakeFetch(200, signInShape('Back at Parent'))
    const response = await groupService.returnToGroup()

    assert.equal(calls[0].init.method, 'POST')
    assert.ok(calls[0].url.pathname.endsWith('/group/return'), calls[0].url.pathname)
    assert.ok(!calls[0].url.pathname.includes('/api/'), 'a web route: no /api prefix')
    assert.deepEqual(jsonBody(calls[0]), { type: 'API' })
    assert.equal(calls[0].init.credentials, 'include')
    assert.equal(response.sessionData?.token, 'branch-token')
  })
})

describe('what a refusal looks like to the screen', () => {
  const refusals: Array<[number, string]> = [
    [404, 'Not found.'],
    [409, 'This branch has no login for you yet.'],
    [422, 'You are already in this institute.'],
  ]

  for (const [status, message] of refusals) {
    it(`HTTP ${status}: rejects with the server's own message, which describeGroupError shows verbatim`, async () => {
      fakeFetch(status, { status: 0, message })
      await assert.rejects(groupService.switchTo(21), (error: unknown) => {
        assert.ok(error instanceof ApiError)
        assert.equal(error.status, status)
        assert.equal(describeGroupError(error), message)
        return true
      })
    })
  }

  it('"Academic Term Date Expired" arrives as HTTP 200 with status 0, and is thrown, not stored as a session', async () => {
    fakeFetch(200, { status: 0, message: 'Academic Term Date Expired' })
    await assert.rejects(groupService.switchTo(21), (error: unknown) => {
      assert.ok(error instanceof GroupSwitchError)
      assert.equal(error.message, 'Academic Term Date Expired')
      assert.equal(describeGroupError(error), 'Academic Term Date Expired')
      return true
    })
  })

  it('a success with no token in it is refused too: there would be nothing to store', async () => {
    fakeFetch(200, { status: 1, message: 'Entered Branch' })
    await assert.rejects(groupService.returnToGroup(), (error: unknown) => error instanceof GroupSwitchError)
  })

  it('a network failure and an unknown error get a plain sentence, never an empty one', () => {
    assert.match(describeGroupError(new TypeError('Failed to fetch')), /Unable to reach the server/)
    assert.equal(describeGroupError(new Error('boom')), 'Could not change institute. Please try again.')
    assert.equal(describeGroupError(undefined, 'custom'), 'custom')
  })
})
