import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { w } from '../scaffolds/dom-test-kit'
import { ApiError } from '../../services/core/api-client'
import {
  OFFER_TEMPLATE_WRITE_REFUSED,
  describeOfferTemplateFailure,
  offerTemplatesService,
} from '../../services/talent/offer-templates'
import { PLACEHOLDERS, SINGLE, TEACHER, VISITING } from './offer-templates-kit'

/**
 * The offer template service against a stand-in `fetch`: exactly what it asks for and sends, and the words it makes of a failure.
 * Like services/talent/me.ts, NO SUBJECT IS SENT: the tests read the real request for any way a caller could name an organisation or a person.
 */

interface Seen {
  method: string
  path: string
  search: string
  body: unknown
  headers: Record<string, string>
}

let seen: Seen[] = []
let answer: (call: Seen) => { status?: number; body: unknown } = () => ({ body: { status: 1, message: 'Success', data: null } })
const original = globalThis.fetch

const envelope = (data: unknown) => ({ status: 1, message: 'Success', data })
const BASE = '/talent/admin/offer-templates'

beforeEach(() => {
  seen = []
  w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: 6, user_id: 28, user_profile_id: 4, syear: 2026 }))
  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string; headers?: Record<string, string> }) => {
    const url = new URL(String(input), 'http://test.local')
    const call: Seen = { method: init?.method ?? 'GET', path: url.pathname, search: url.search, body: init?.body ? JSON.parse(init.body) : undefined, headers: init?.headers ?? {} }
    seen.push(call)
    const reply = answer(call)
    return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch
})

afterEach(() => {
  globalThis.fetch = original
  w.localStorage.clear()
  answer = () => ({ body: envelope(null) })
})

const pathOf = (call: Seen) => call.path.slice(call.path.indexOf(BASE))

describe('the calls', () => {
  it('GET the list asks with the bearer token and nothing that names an organisation or a person', async () => {
    answer = () => ({ body: envelope([TEACHER, VISITING, SINGLE]) })
    const rows = await offerTemplatesService.list()

    assert.equal(seen.length, 1)
    assert.equal(seen[0].method, 'GET')
    assert.equal(pathOf(seen[0]), BASE)
    assert.equal(seen[0].search, '', 'no query: no sub_institute_id, no user_id, and no token in the address')
    assert.equal(seen[0].body, undefined)
    assert.equal(seen[0].headers.Authorization, 'Bearer test-token')
    assert.deepEqual(rows.map((row) => [row.id, row.title, row.status, row.used_by_offers]), [
      [7031, 'Teacher offer letter', 'active', 3],
      [9054, 'Visiting faculty', 'archived', 0],
      [1107, 'Support staff', 'active', 1],
    ])
  })

  it('reads a row the server wrote loosely: numbers sent as text, a missing count, a status of 0', async () => {
    answer = () => ({ body: envelope([{ id: '12', title: 'Loose', status: 0, used_by_offers: '4', sort_order: '', updated_at: '', created_by_name: '  ' }, { id: 13, title: 'Bare' }]) })
    const rows = await offerTemplatesService.list()
    assert.deepEqual(rows[0], { id: 12, title: 'Loose', status: 'archived', sort_order: null, used_by_offers: 4, updated_at: null, created_by_name: null })
    assert.deepEqual(rows[1], { id: 13, title: 'Bare', status: 'active', sort_order: null, used_by_offers: 0, updated_at: null, created_by_name: null })
  })

  it('a list that is not a list is an empty list, not a crash', async () => {
    answer = () => ({ body: envelope(null) })
    assert.deepEqual(await offerTemplatesService.list(), [])
  })

  it('GET /placeholders asks for the details a letter can merge in, and fills in a missing token from the key', async () => {
    answer = () => ({ body: envelope([...PLACEHOLDERS.slice(0, 2), { key: 'today', label: 'Today' }]) })
    const details = await offerTemplatesService.placeholders()
    assert.equal(pathOf(seen[0]), `${BASE}/placeholders`)
    assert.equal(seen[0].method, 'GET')
    assert.equal(seen[0].search, '')
    assert.deepEqual(details[0], PLACEHOLDERS[0])
    assert.deepEqual(details[2], { key: 'today', token: '{today}', label: 'Today', sample: '' })
  })

  it('GET one template asks for that id and nothing else, and returns the letter text', async () => {
    answer = () => ({ body: envelope({ id: 7031, title: TEACHER.title, body: TEACHER.body, status: 'active', sort_order: 1, updated_at: TEACHER.updated_at }) })
    const template = await offerTemplatesService.get(7031)
    assert.equal(pathOf(seen[0]), `${BASE}/7031`)
    assert.equal(seen[0].search, '')
    assert.equal(template.body, TEACHER.body)
    assert.equal(template.title, 'Teacher offer letter')
  })

  it('refuses an id that is not a whole number above zero, without asking the server', async () => {
    for (const bad of [0, -3, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      await assert.rejects(() => offerTemplatesService.get(bad), /could not be identified/)
      await assert.rejects(() => offerTemplatesService.update(bad, { title: 'a', body: 'b' }), /could not be identified/)
      await assert.rejects(() => offerTemplatesService.archive(bad), /could not be identified/)
      await assert.rejects(() => offerTemplatesService.restore(bad), /could not be identified/)
    }
    assert.equal(seen.length, 0)
  })

  it('POST /preview sends the letter text in `body`, and reads the document and the unknown details', async () => {
    answer = () => ({ body: envelope({ html: '<html><body>Hi</body></html>', unknown_placeholders: ['foo', 7] }) })
    const preview = await offerTemplatesService.preview('Dear {candidate_name} {foo}')
    assert.equal(seen[0].method, 'POST')
    assert.equal(pathOf(seen[0]), `${BASE}/preview`)
    assert.deepEqual(seen[0].body, { body: 'Dear {candidate_name} {foo}' })
    assert.equal(seen[0].search, '')
    assert.deepEqual(preview, { html: '<html><body>Hi</body></html>', unknown_placeholders: ['foo', '7'] })
  })

  it('POST create sends exactly the title in `title` and the text in `body`, and no organisation, person or creator', async () => {
    answer = () => ({ status: 201, body: envelope({ id: 2000, title: 'New one', body: 'Text', status: 'active', sort_order: null, updated_at: '2027-02-01 08:00:00' }) })
    const made = await offerTemplatesService.create({ title: 'New one', body: 'Text' })
    assert.equal(seen[0].method, 'POST')
    assert.equal(pathOf(seen[0]), BASE)
    assert.deepEqual(seen[0].body, { title: 'New one', body: 'Text' }, 'nothing else rides along: not created_by, not sub_institute_id, not module_name, not status')
    assert.equal(seen[0].search, '')
    assert.equal(made.id, 2000)
  })

  it('sends sort_order only when there is one', async () => {
    answer = () => ({ body: envelope({ id: 5, title: 'a', body: 'b', status: 'active' }) })
    await offerTemplatesService.create({ title: 'a', body: 'b', sort_order: 4 })
    assert.deepEqual(seen[0].body, { title: 'a', body: 'b', sort_order: 4 })
  })

  it('PUT update goes to that id with the same two fields', async () => {
    answer = () => ({ body: envelope({ id: 7031, title: 'Renamed', body: 'New text', status: 'active' }) })
    await offerTemplatesService.update(7031, { title: 'Renamed', body: 'New text' })
    assert.equal(seen[0].method, 'PUT')
    assert.equal(pathOf(seen[0]), `${BASE}/7031`)
    assert.deepEqual(seen[0].body, { title: 'Renamed', body: 'New text' })
    assert.equal(seen[0].search, '')
  })

  it('archive and restore are POSTs to that id, with an empty body', async () => {
    answer = (call) => ({ body: envelope({ id: 7031, title: 't', body: 'b', status: call.path.endsWith('/archive') ? 'archived' : 'active' }) })
    const archived = await offerTemplatesService.archive(7031)
    const restored = await offerTemplatesService.restore(7031)
    assert.deepEqual(seen.map((call) => `${call.method} ${pathOf(call)}`), [`POST ${BASE}/7031/archive`, `POST ${BASE}/7031/restore`])
    assert.deepEqual(seen.map((call) => call.body), [{}, {}])
    assert.deepEqual(seen.map((call) => call.search), ['', ''])
    assert.equal(archived.status, 'archived')
    assert.equal(restored.status, 'active')
  })

  it('a 200 whose envelope says it failed is an error with the server\'s words', async () => {
    answer = () => ({ body: { status: 0, message: 'Nothing was saved.' } })
    await assert.rejects(() => offerTemplatesService.list(), /Nothing was saved\./)
  })

  it('no request, of any kind, carries a person or an organisation', async () => {
    answer = () => ({ body: envelope({ id: 1, title: 't', body: 'b', status: 'active' }) })
    await offerTemplatesService.get(1)
    await offerTemplatesService.preview('x')
    await offerTemplatesService.create({ title: 'a', body: 'b' })
    await offerTemplatesService.update(1, { title: 'a', body: 'b' })
    await offerTemplatesService.archive(1)
    await offerTemplatesService.restore(1)
    for (const call of seen) {
      const everything = `${call.search} ${JSON.stringify(call.body ?? {})}`
      assert.doesNotMatch(everything, /user_id|employee_id|sub_institute_id|organization_id|created_by|token/, `${call.method} ${call.path} names somebody`)
    }
  })
})

describe('failures, in words', () => {
  async function failed(status: number, body: unknown) {
    answer = () => ({ status, body })
    try {
      await offerTemplatesService.create({ title: 'a', body: 'b' })
    } catch (error) {
      return error
    }
    assert.fail('the call should have failed')
  }

  it('a 403 is a refusal, whatever words the server used, and carries its status', async () => {
    const error = await failed(403, { status: 0, message: 'You do not have permission to perform this action.' })
    assert.ok(error instanceof ApiError)
    assert.equal((error as ApiError).status, 403)
    const failure = describeOfferTemplateFailure(error, 'fallback')
    assert.equal(failure.kind, 'refused')
    assert.equal(OFFER_TEMPLATE_WRITE_REFUSED, 'Only an administrator or HR can change letter templates.')
  })

  it('a 422 keeps each field\'s first sentence, so the screen can put it beside that field', async () => {
    const error = await failed(422, { status: 0, message: 'The given data was invalid.', errors: { title: ['Another template already has that title.', 'second'], body: ['These details are not known: {foo}.'] } })
    const failure = describeOfferTemplateFailure(error, 'fallback')
    assert.equal(failure.kind, 'rule')
    assert.deepEqual(failure.fields, { title: 'Another template already has that title.', body: 'These details are not known: {foo}.' })
    assert.equal(failure.message, 'Another template already has that title.', 'Laravel\'s own "The given data was invalid." says nothing, so the first field\'s sentence stands in')
  })

  it('a 401 says the session ended, a dropped connection says so, a 500 keeps the fallback, a 404 says it is gone', async () => {
    assert.equal(describeOfferTemplateFailure(await failed(401, { status: 0, message: 'Invalid token' }), 'x').kind, 'session')
    assert.equal(describeOfferTemplateFailure(new TypeError('Failed to fetch'), 'x').kind, 'network')
    const fault = describeOfferTemplateFailure(await failed(500, '<html>oops</html>'), 'The template could not be saved.')
    assert.equal(fault.kind, 'fault')
    assert.equal(fault.message, 'The template could not be saved.')
    const missing = describeOfferTemplateFailure(await failed(404, { status: 0, message: 'That template could not be found.' }), 'x')
    assert.equal(missing.kind, 'missing')
    assert.equal(missing.message, 'That template could not be found.')
  })
})
