import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'
import { installDom } from '../ui-regression/dom-env'

/**
 * The calls to the server, with `fetch` replaced: one route each, the verb, the path, the query, the body, and what comes back. The fake page gives the client its
 * session (the token the real one reads from the browser), which is all `platformRequest` needs from the world.
 */

const w = installDom()

interface Sent {
  url: string
  method: string
  headers: Record<string, string>
  body: unknown
}

let sent: Sent[] = []
let reply: { status: number; body: unknown } = { status: 200, body: { success: true, message: 'ok', data: {} } }

globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
  sent.push({
    url: String(url),
    method: init?.method ?? 'GET',
    headers: (init?.headers ?? {}) as Record<string, string>,
    body: init?.body === undefined ? undefined : JSON.parse(String(init.body)),
  })
  return new Response(JSON.stringify(reply.body), { status: reply.status })
}) as typeof fetch

const ok = (data: unknown) => {
  reply = { status: 200, body: { success: true, message: 'ok', data } }
}

/** `/api/platform/field-settings/...` split into the part after the prefix and the query. */
function parts(call: Sent) {
  const url = new URL(call.url, 'http://localhost')
  return { path: url.pathname.replace(/^\/api\/platform/, ''), query: url.searchParams }
}

beforeEach(() => {
  sent = []
  w.localStorage.setItem('userData', JSON.stringify({ token: 'tok-123' }))
  ok({ id: 5 })
})

const client = () => import('./client')

describe('every call', () => {
  it('goes to its own route with its own verb, and carries only what the contract names', async () => {
    const c = await client()

    await c.getCatalogue()
    await c.getForm('tbluser', 'create')
    await c.createField({ entity: 'tbluser', label: 'Shoe size', type: 'number', required: true, scope: 'group', options: [{ label: 'A' }] })
    await c.updateField(5, { label: 'Changed', help_text: null })
    await c.hideField(5)
    await c.showField(5)
    await c.moveField(5, 'down')
    await c.previewOffer(5)
    await c.offerField(5)
    await c.setOrgState(5, false)
    await c.getImpact(5)
    await c.resolveFields('tbluser', 'edit', 9)
    await c.getValues('tbluser', [1, 2, 3])
    await c.getRecordValues('tbluser', 9)
    await c.saveValues('tbluser', 9, { '11': '+91 98765 43210', '12': null })

    const seen = sent.map((call) => {
      const { path, query } = parts(call)
      return `${call.method} ${path}${query.size ? `?${query.toString()}` : ''}`
    })

    assert.deepEqual(seen, [
      'GET /field-settings/catalogue',
      'GET /field-settings/forms/tbluser?surface=create',
      'POST /field-settings/fields',
      'PUT /field-settings/fields/5',
      'POST /field-settings/fields/5/hide',
      'POST /field-settings/fields/5/show',
      'POST /field-settings/fields/5/move',
      'POST /field-settings/fields/5/offer?dry=1',
      'POST /field-settings/fields/5/offer',
      'POST /field-settings/fields/5/org-state',
      'GET /field-settings/fields/5/impact',
      'GET /field-settings/resolve/tbluser/edit?record=9',
      'GET /field-settings/values/tbluser?ids=1%2C2%2C3',
      'GET /field-settings/values/tbluser/9',
      'POST /field-settings/values/tbluser/9',
    ])

    assert.deepEqual(sent[2].body, { entity: 'tbluser', label: 'Shoe size', type: 'number', required: true, scope: 'group', options: [{ label: 'A' }] })
    assert.deepEqual(sent[3].body, { label: 'Changed', help_text: null })
    assert.deepEqual(sent[6].body, { direction: 'down' })
    assert.deepEqual(sent[9].body, { enabled: false })
    assert.deepEqual(sent[14].body, { values: { '11': '+91 98765 43210', '12': null } })
    for (const index of [0, 1, 4, 5, 7, 8, 10, 11, 12, 13]) assert.equal(sent[index].body, undefined, `call ${index} has no body`)
    assert.equal(parts(sent[12]).query.get('ids'), '1,2,3')
  })

  it('signs every call with the token and asks for JSON, and names no organisation anywhere: the server takes it from the token', async () => {
    const c = await client()
    await c.getCatalogue()
    await c.createField({ entity: 'tbluser', label: 'A', type: 'text' })
    await c.saveValues('tbluser', 1, { '1': 'x' })

    for (const call of sent) {
      assert.equal(call.headers.Authorization, 'Bearer tok-123')
      assert.equal(call.headers.Accept, 'application/json')
      const everything = JSON.stringify([call.url, call.headers, call.body])
      assert.ok(!/sub_institute|institute_id|organisation_id|x-organi[sz]ation/i.test(everything), everything)
    }
    assert.equal(sent[1].headers['Content-Type'], 'application/json')
    assert.equal(sent[0].headers['Content-Type'], undefined, 'a read sends no body and says nothing about one')
  })

  it('writes a record kind into the path safely', async () => {
    const c = await client()
    await c.getForm('weird/key ?', 'create')
    await c.resolveFields('a b', 'create')
    assert.equal(parts(sent[0]).path, '/field-settings/forms/weird%2Fkey%20%3F')
    assert.equal(parts(sent[1]).path, '/field-settings/resolve/a%20b/create')
  })

  it('asks for a record’s answers only when it has a record: an Add screen has none', async () => {
    const c = await client()
    await c.resolveFields('tbluser', 'create')
    await c.resolveFields('tbluser', 'create', null)
    await c.resolveFields('tbluser', 'create', 0)
    for (const call of sent) assert.equal(parts(call).query.size, 0)
  })

  it('asks for the answers of a list for every field, or only for the fields named', async () => {
    const c = await client()
    await c.getValues('tbluser', [5, 6])
    await c.getValues('tbluser', [5, 6], [])
    await c.getValues('tbluser', [5, 6], [11, 12])

    assert.deepEqual(sent.map((call) => parts(call).path), ['/field-settings/values/tbluser', '/field-settings/values/tbluser', '/field-settings/values/tbluser'])
    assert.equal(parts(sent[0]).query.get('ids'), '5,6')
    assert.equal(parts(sent[0]).query.has('fields'), false, 'no field named: every field the person may see in a list')
    assert.equal(parts(sent[1]).query.has('fields'), false, 'an empty list names no field')
    assert.equal(parts(sent[2]).query.get('fields'), '11,12')
  })

  it('returns what is inside the envelope', async () => {
    const c = await client()
    ok({ answers: 312 })
    assert.deepEqual(await c.getImpact(1), { answers: 312 })
    ok({ organisations: 12, key_clashes: [{ organisation: 'North campus' }] })
    assert.deepEqual(await c.previewOffer(1), { organisations: 12, key_clashes: [{ organisation: 'North campus' }] })
  })
})

describe('one record’s answers', () => {
  it('reads the reply as field id to answer', async () => {
    const c = await client()
    ok({ fields: [{ id: 11, key: 'a', label: 'A', type: 'text' }], values: { '11': 'x', '12': null } })
    assert.deepEqual(await c.getRecordValues('tbluser', 9), { fields: [{ id: 11, key: 'a', label: 'A', type: 'text' }], values: { '11': 'x', '12': null } })
  })

  it('reads the batch form of the reply too, picking the record asked for', async () => {
    const c = await client()
    ok({ fields: [], values: { '9': { '11': 'x' }, '10': { '11': 'other' } } })
    assert.deepEqual((await c.getRecordValues('tbluser', 9)).values, { '11': 'x' })
  })

  it('reads a reply with no answers as none', async () => {
    const c = await client()
    ok({})
    assert.deepEqual(await c.getRecordValues('tbluser', 9), { fields: [], values: {} })
  })
})

describe('a refusal', () => {
  it('arrives as an error with the status, the sentence and the field messages', async () => {
    const c = await client()
    reply = { status: 422, body: { success: false, message: 'This could not be saved.', errors: { 'custom_fields.11': ['Enter a phone number.'], label: ['Give it a name.'] } } }

    await assert.rejects(c.createField({ entity: 'tbluser', label: '', type: 'text' }), (cause: unknown) => {
      assert.ok(cause instanceof c.PlatformApiError)
      assert.equal((cause as InstanceType<typeof c.PlatformApiError>).status, 422)
      assert.equal(cause.message, 'This could not be saved.')
      assert.deepEqual((cause as InstanceType<typeof c.PlatformApiError>).fieldErrors, { 'custom_fields.11': ['Enter a phone number.'], label: ['Give it a name.'] })
      return true
    })
  })

  it('is an error even with a 200 when the envelope says it failed', async () => {
    const c = await client()
    reply = { status: 200, body: { success: false, message: 'Nope' } }
    await assert.rejects(c.hideField(1), /Nope/)
  })

  it('says to sign in when there is no session, and sends nothing', async () => {
    const c = await client()
    w.localStorage.removeItem('userData')
    await assert.rejects(c.getCatalogue(), /Sign in to use Platform Services/)
    assert.equal(sent.length, 0)
  })

  it('is read as lists of sentences, whether the server sent a list or one sentence, dropping blanks', async () => {
    const c = await client()
    const cause = new c.PlatformApiError('x', 422, { a: ['One.', '  ', 'Two.'], b: 'Single sentence.', c: [], d: '', e: 5 } as unknown as Record<string, string[]>)
    assert.deepEqual(c.fieldMessages(cause), { a: ['One.', 'Two.'], b: ['Single sentence.'] })
    assert.deepEqual(c.fieldMessages(new Error('plain')), {})
    assert.deepEqual(c.fieldMessages(null), {})
    assert.deepEqual(c.fieldMessages(new c.PlatformApiError('x', 500)), {})

    // The older client of the Sales and Marketing screens carries the same sentences as `errors`.
    const older = Object.assign(new Error('Some custom fields need attention.'), { errors: { 'custom_fields.11': ['This field is required.'], note: 'Single.', empty: [''], odd: 7 } })
    assert.deepEqual(c.fieldMessages(older), { 'custom_fields.11': ['This field is required.'], note: ['Single.'] })
    assert.deepEqual(c.fieldMessages(Object.assign(new Error('x'), { errors: 'not an object' })), {})
    assert.deepEqual(c.fieldMessages(Object.assign(new Error('x'), { errors: ['a list'] })), {})
    assert.deepEqual(c.fieldMessages({ errors: { a: ['not an Error'] } }), {}, 'only a failure carries messages')
  })

  it('has the object a screen takes: every route, once', async () => {
    const c = await client()
    assert.deepEqual(Object.keys(c.fieldsClient).sort(), [
      'createField', 'getCatalogue', 'getForm', 'getImpact', 'getRecordValues', 'getValues', 'hideField', 'moveField', 'offerField', 'previewOffer', 'resolveFields', 'saveValues', 'setOrgState', 'showField', 'updateField',
    ])
    for (const fn of Object.values(c.fieldsClient)) assert.equal(typeof fn, 'function')
  })
})
