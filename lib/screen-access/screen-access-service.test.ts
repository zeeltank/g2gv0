/**
 * The request the shell sends to learn which screens the role may not open, read off the wire: `fetch` is replaced, so everything between the call and the network
 * is the real thing (webClient, withLaravelParams, the error builder). What the hook can know about a failure is the HTTP status and the server's sentence, and
 * those are checked here too.
 */
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { ApiError } from '../../services/core'
import { screenAccessService } from '../../services/navigation/screen-access'
import type { LaravelContext } from '../laravel-context'

const context: LaravelContext = {
  token: 'tok-1',
  subInstituteId: '6',
  syear: '2026',
  userId: '2',
  organizationId: '6',
  orgType: 'ORG',
  profileId: '4',
}

interface Seen {
  method: string
  path: string
  query: URLSearchParams
  body: string | undefined
}

let seen: Seen[]
let answer: { status?: number; body: unknown }
const realFetch = globalThis.fetch

beforeEach(() => {
  seen = []
  answer = { body: { status_code: 1, message: 'Success', data: { administrator: false, denied_links: ['/module/a/b'] } } }
  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string }) => {
    const url = new URL(String(input), 'http://test.local')
    seen.push({ method: init?.method ?? 'GET', path: url.pathname, query: url.searchParams, body: init?.body })
    return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch
})

afterEach(() => {
  globalThis.fetch = realFetch
})

describe('the screen access read', () => {
  it('is one GET to ajax_screen_access_g2g carrying the session in the query string, like every other read', async () => {
    await screenAccessService.get(context)

    assert.equal(seen.length, 1, 'one request')
    const call = seen[0]
    assert.equal(call.method, 'GET')
    assert.ok(call.path.endsWith('/user/ajax_screen_access_g2g'), call.path)
    assert.equal(call.body, undefined)
    assert.equal(call.query.get('token'), 'tok-1')
    assert.equal(call.query.get('sub_institute_id'), '6')
    assert.equal(call.query.get('user_id'), '2')
    assert.equal(call.query.get('profile_id'), '4', 'the caller\'s own role: the server reads the real one from the token')
    assert.equal(call.query.get('type'), 'API')
  })

  it('hands back the server\'s answer as it came', async () => {
    const response = await screenAccessService.get(context)

    assert.equal(response.status_code, 1)
    assert.equal(response.data.administrator, false)
    assert.deepEqual(response.data.denied_links, ['/module/a/b'])
  })

  it('rejects with the status for every refusal, so the caller can fail open on each', async () => {
    for (const status of [401, 403, 404, 500, 503]) {
      answer = { status, body: { status_code: 0, message: `Refused with ${status}` } }
      const error = await screenAccessService.get(context).then(
        () => assert.fail('the request should have been refused'),
        (reason: unknown) => reason,
      )
      assert.ok(error instanceof ApiError, `${status} is an ApiError`)
      assert.equal(error.status, status)
      assert.equal(error.message, `Refused with ${status}`)
    }
  })

  it('rejects when a 200 does not carry JSON', async () => {
    globalThis.fetch = (async () => new Response('<html>Maintenance</html>', { status: 200, headers: { 'Content-Type': 'text/html' } })) as typeof fetch
    await assert.rejects(() => screenAccessService.get(context))
  })
})
