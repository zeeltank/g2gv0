import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { w } from '../scaffolds/dom-test-kit'
import { ApiError } from '../../services/core/api-client'
import {
  BULK_EMAIL_LIMIT,
  BULK_LIMIT,
  EMAIL_DETAILS,
  TAG_MAX,
  TOO_OFTEN_SENTENCE,
  applicationIdsOf,
  candidatesIn,
  checkTag,
  describeBulkFailure,
  limitSentence,
  newBatchId,
  recruitmentBulkService,
  sameTag,
  selectionSentence,
} from '../../services/talent/recruitment-bulk'
import { readAssignment } from '../../hooks/use-recruitment'
import { MAIL_GATE_REASON, ROSTER, TAGS_IN_USE } from './recruitment-bulk-kit'

/**
 * The bulk-action service against a stand-in `fetch`: exactly what it asks for and sends (method, path, body), that NO SUBJECT is ever sent, and the words it makes
 * of a failure. Also the pure rules the dialogs lean on: the limits, the tag rule, and how an application row's recruiter and tags are read.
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

const tail = (call: Seen, from: string) => call.path.slice(call.path.indexOf(from))

/** Any key in a request that could name an organisation or a person. */
const SUBJECT_KEYS = ['sub_institute_id', 'user_id', 'created_by', 'token', 'tenant_id', 'employee_id']
function assertNoSubject(call: Seen) {
  assert.equal(call.search, '', 'no query: no sub_institute_id, no user_id, and no token in the address')
  assert.equal(call.headers.Authorization, 'Bearer test-token', 'the token goes in the header')
  const sent = call.body && typeof call.body === 'object' ? Object.keys(call.body as object) : []
  for (const key of SUBJECT_KEYS) assert.ok(!sent.includes(key), `${key} is not sent`)
}

describe('the lists', () => {
  it('GET /talent/recruiters reads names and roles, and sends nothing that names an organisation or a person', async () => {
    answer = () => ({ body: envelope(ROSTER) })
    const rows = await recruitmentBulkService.recruiters()

    assert.equal(seen.length, 1)
    assert.equal(seen[0].method, 'GET')
    assert.equal(tail(seen[0], '/talent/recruiters'), '/talent/recruiters')
    assert.equal(seen[0].body, undefined)
    assertNoSubject(seen[0])
    assert.deepEqual(rows, [
      { user_id: 7041, name: 'Asha Rao', role: 'Recruiter' },
      { user_id: 7042, name: 'Meera Shah', role: 'HR Manager' },
    ])
  })

  it('GET /talent/application-tags reads the tags and their counts; a blank tag is dropped; a count sent as text is a number', async () => {
    answer = () => ({ body: envelope([...TAGS_IN_USE, { tag: '  ', count: 9 }, { tag: 'Referral', count: '3' }]) })
    const rows = await recruitmentBulkService.tags()

    assert.equal(seen[0].method, 'GET')
    assert.equal(tail(seen[0], '/talent/application-tags'), '/talent/application-tags')
    assertNoSubject(seen[0])
    assert.deepEqual(rows, [
      { tag: 'Strong fit', count: 4 },
      { tag: 'Hold', count: 2 },
      { tag: 'Referral', count: 3 },
    ])
  })

  it('a list that is not a list is an empty list, not a crash', async () => {
    answer = () => ({ body: envelope(null) })
    assert.deepEqual(await recruitmentBulkService.recruiters(), [])
    assert.deepEqual(await recruitmentBulkService.tags(), [])
  })
})

describe('assigning a recruiter', () => {
  it('POST /talent/applications/bulk/recruiter sends exactly the application ids (whole numbers, each once) and the recruiter', async () => {
    answer = () => ({ body: envelope({ updated: 2, skipped: [{ application_id: 5103, reason: 'Candidate not found.' }] }) })
    const change = await recruitmentBulkService.assignRecruiter(['5101', '5102', '5101'], 7041)

    assert.equal(seen.length, 1)
    assert.equal(seen[0].method, 'POST')
    assert.equal(tail(seen[0], '/talent/applications/bulk/recruiter'), '/talent/applications/bulk/recruiter')
    assert.deepEqual(seen[0].body, { application_ids: [5101, 5102], recruiter_id: 7041 })
    assertNoSubject(seen[0])
    assert.deepEqual(change, { updated: 2, skipped: [{ application_id: 5103, reason: 'Candidate not found.' }] })
  })

  it('null takes the recruiter off: `recruiter_id: null` is sent, not left out', async () => {
    answer = () => ({ body: envelope({ updated: 1, skipped: [] }) })
    await recruitmentBulkService.assignRecruiter(['5102'], null)
    assert.deepEqual(seen[0].body, { application_ids: [5102], recruiter_id: null })
    assert.ok('recruiter_id' in (seen[0].body as object))
  })

  it('reads an answer written loosely: counts as text, a skip with no reason, no skipped list at all', async () => {
    answer = () => ({ body: envelope({ updated: '3', skipped: [{ application_id: '9', reason: '' }] }) })
    assert.deepEqual(await recruitmentBulkService.assignRecruiter(['1'], 7041), { updated: 3, skipped: [{ application_id: 9, reason: 'It was left as it was.' }] })
    answer = () => ({ body: envelope({ updated: 1 }) })
    assert.deepEqual(await recruitmentBulkService.assignRecruiter(['1'], 7041), { updated: 1, skipped: [] })
  })

  it('refuses ids that are not whole numbers, and an empty choice, without asking the server', async () => {
    await assert.rejects(() => recruitmentBulkService.assignRecruiter(['abc'], 7041), /could not be identified/)
    await assert.rejects(() => recruitmentBulkService.assignRecruiter(['0'], 7041), /could not be identified/)
    await assert.rejects(() => recruitmentBulkService.assignRecruiter([], 7041), /at least one candidate/)
    assert.equal(seen.length, 0)
  })
})

describe('changing tags', () => {
  it('POST /talent/applications/bulk/tags sends add and remove when they hold something, and only then', async () => {
    answer = () => ({ body: envelope({ updated: 3, skipped: [] }) })
    await recruitmentBulkService.changeTags(['5101', '5102', '5103'], { add: ['Strong fit', 'Referral'], remove: ['Hold'] })
    await recruitmentBulkService.changeTags(['5101'], { add: ['Strong fit'], remove: [] })
    await recruitmentBulkService.changeTags(['5101'], { add: [], remove: ['Hold'] })

    assert.equal(seen.length, 3)
    for (const call of seen) {
      assert.equal(call.method, 'POST')
      assert.equal(tail(call, '/talent/applications/bulk/tags'), '/talent/applications/bulk/tags')
      assertNoSubject(call)
    }
    assert.deepEqual(seen[0].body, { application_ids: [5101, 5102, 5103], add: ['Strong fit', 'Referral'], remove: ['Hold'] })
    assert.deepEqual(seen[1].body, { application_ids: [5101], add: ['Strong fit'] })
    assert.deepEqual(seen[2].body, { application_ids: [5101], remove: ['Hold'] })
  })
})

describe('sending e-mail', () => {
  const outcome = {
    batch_id: 'batch-0001',
    counts: { sent: 1, not_sent: 1, failed: 0 },
    mail_open: true,
    results: [
      { application_id: 5101, name: 'Kavya Iyer', result: 'sent', reason: null },
      { application_id: 5104, name: 'Nila Verma', result: 'not_sent', reason: 'No valid e-mail address.' },
    ],
  }

  it('POST /talent/applications/bulk/email sends the ids, the subject and the message, trimmed, and nothing else', async () => {
    answer = () => ({ body: envelope(outcome) })
    const answered = await recruitmentBulkService.sendEmail(['5101', '5104'], { subject: '  Next steps  ', body: '\nHello {candidate_name},\nThank you.\n  ' })

    assert.equal(seen.length, 1)
    assert.equal(seen[0].method, 'POST')
    assert.equal(tail(seen[0], '/talent/applications/bulk/email'), '/talent/applications/bulk/email')
    assert.deepEqual(seen[0].body, { application_ids: [5101, 5104], subject: 'Next steps', body: 'Hello {candidate_name},\nThank you.' })
    assertNoSubject(seen[0])
    assert.equal(answered.batch_id, 'batch-0001')
    assert.deepEqual(answered.counts, { sent: 1, not_sent: 1, failed: 0 })
    assert.equal(answered.mail_open, true)
    assert.equal(answered.logged, true, 'an answer that does not say is taken as saved')
    assert.deepEqual(answered.results.map((row) => [row.name, row.result, row.reason]), [
      ['Kavya Iyer', 'sent', null],
      ['Nila Verma', 'not_sent', 'No valid e-mail address.'],
    ])
  })

  it('mail_open false is kept as false; anything else is open; counts are tallied from the rows when the server leaves them out', async () => {
    answer = () => ({ body: envelope({ ...outcome, mail_open: false, results: [{ application_id: 5101, name: 'Kavya Iyer', result: 'not_sent', reason: MAIL_GATE_REASON }], counts: undefined }) })
    const closed = await recruitmentBulkService.sendEmail(['5101'], { subject: 'a', body: 'b' })
    assert.equal(closed.mail_open, false)
    assert.deepEqual(closed.counts, { sent: 0, not_sent: 1, failed: 0 })

    answer = () => ({ body: envelope({ ...outcome, logged: false }) })
    assert.equal((await recruitmentBulkService.sendEmail(['5101'], { subject: 'a', body: 'b' })).logged, false, 'the server says the record could not be saved')

    answer = () => ({ body: envelope({ results: [{ application_id: 1, name: '', result: 'maybe', reason: ' ' }] }) })
    const loose = await recruitmentBulkService.sendEmail(['1'], { subject: 'a', body: 'b' })
    assert.equal(loose.mail_open, true)
    assert.deepEqual(loose.results, [{ application_id: 1, name: 'A candidate', result: 'not_sent', reason: null }], 'an unknown result is "not sent", never "sent"')
  })

  it('the reference of the message is sent when there is one, and left out when there is not (an older caller)', async () => {
    answer = () => ({ body: envelope(outcome) })
    await recruitmentBulkService.sendEmail(['5101'], { subject: 'a', body: 'b', batchId: '7f9c24e8-3b1a-4c55-8f0e-0d2f6a1b9c11' })
    await recruitmentBulkService.sendEmail(['5101'], { subject: 'a', body: 'b' })

    assert.deepEqual(seen[0].body, { application_ids: [5101], subject: 'a', body: 'b', batch_id: '7f9c24e8-3b1a-4c55-8f0e-0d2f6a1b9c11' })
    assert.deepEqual(seen[1].body, { application_ids: [5101], subject: 'a', body: 'b' })
    assertNoSubject(seen[0])
  })

  it('reads what a repeat and a stopped batch add to the answer; an older answer without them says "not repeated, nobody left alone, no state"', async () => {
    answer = () => ({ body: envelope({ ...outcome, replayed: true, not_attempted: [{ application_id: 5104, name: 'Nila Verma' }, { application_id: 5105 }], state: 'interrupted' }) })
    const repeated = await recruitmentBulkService.sendEmail(['5101'], { subject: 'a', body: 'b' })
    assert.equal(repeated.replayed, true)
    assert.deepEqual(repeated.not_attempted, [{ application_id: 5104, name: 'Nila Verma' }, { application_id: 5105, name: 'A candidate' }])
    assert.equal(repeated.state, 'interrupted')

    answer = () => ({ body: envelope(outcome) })
    const older = await recruitmentBulkService.sendEmail(['5101'], { subject: 'a', body: 'b' })
    assert.equal(older.replayed, false)
    assert.deepEqual(older.not_attempted, [])
    assert.equal(older.state, null)

    answer = () => ({ body: envelope({ ...outcome, replayed: 'yes', state: 'weird' }) })
    const odd = await recruitmentBulkService.sendEmail(['5101'], { subject: 'a', body: 'b' })
    assert.equal(odd.replayed, false, 'only a real true counts')
    assert.equal(odd.state, null, 'an unknown state is no state')
  })

  it('GET /talent/applications/bulk/email/{reference} asks what a batch has sent, and sends nothing', async () => {
    answer = () => ({ body: envelope({ ...outcome, state: 'finished', replayed: false, not_attempted: [] }) })
    const found = await recruitmentBulkService.emailBatch('7f9c24e8-3b1a-4c55-8f0e-0d2f6a1b9c11')

    assert.equal(seen.length, 1)
    assert.equal(seen[0].method, 'GET')
    assert.equal(tail(seen[0], '/talent/applications/bulk'), '/talent/applications/bulk/email/7f9c24e8-3b1a-4c55-8f0e-0d2f6a1b9c11')
    assert.equal(seen[0].body, undefined)
    assertNoSubject(seen[0])
    assert.equal(found?.state, 'finished')
    assert.deepEqual(found?.counts, { sent: 1, not_sent: 1, failed: 0 })
  })

  it('a reference the server does not know (404) is "no record", not a failure; any other failure is thrown', async () => {
    answer = () => ({ status: 404, body: { status: 0, message: 'No batch with this reference was found. A batch is kept for 24 hours.', data: null } })
    assert.equal(await recruitmentBulkService.emailBatch('7f9c24e8-3b1a-4c55-8f0e-0d2f6a1b9c11'), null)

    // a 404 in other words is a server that does not know the route: it says nothing about what was sent
    answer = () => ({ status: 404, body: { message: 'The route talent/applications/bulk/email/x could not be found.' } })
    await assert.rejects(() => recruitmentBulkService.emailBatch('7f9c24e8-3b1a-4c55-8f0e-0d2f6a1b9c11'), (error: unknown) => error instanceof ApiError && error.status === 404)

    answer = () => ({ status: 403, body: { status: 0, message: 'You do not have permission to perform this action.', data: null } })
    await assert.rejects(() => recruitmentBulkService.emailBatch('7f9c24e8-3b1a-4c55-8f0e-0d2f6a1b9c11'), (error: unknown) => error instanceof ApiError && error.status === 403)

    answer = () => ({ status: 500, body: { status: 0, message: 'Boom.', data: null } })
    await assert.rejects(() => recruitmentBulkService.emailBatch('7f9c24e8-3b1a-4c55-8f0e-0d2f6a1b9c11'), (error: unknown) => error instanceof ApiError && error.status === 500)
  })

  it('a reference is a version 4 UUID, a new one every time, and still one where crypto.randomUUID does not exist', () => {
    const shape = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    const first = newBatchId()
    const second = newBatchId()
    assert.match(first, shape)
    assert.notEqual(first, second)

    const real = Object.getOwnPropertyDescriptor(globalThis, 'crypto')
    try {
      Object.defineProperty(globalThis, 'crypto', { value: { getRandomValues: (bytes: Uint8Array) => bytes.fill(255) }, configurable: true })
      assert.match(newBatchId(), shape)
      Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true })
      assert.match(newBatchId(), shape)
    } finally {
      if (real) Object.defineProperty(globalThis, 'crypto', real)
      else delete (globalThis as { crypto?: unknown }).crypto
    }
  })

  it('offers exactly the three details the server merges in', () => {
    assert.deepEqual(EMAIL_DETAILS.map((detail) => [detail.token, detail.label]), [
      ['{candidate_name}', 'Candidate name'],
      ['{position}', 'Position'],
      ['{company_name}', 'Company name'],
    ])
  })
})

describe('the limits, checked before any request', () => {
  it('200 for a recruiter and for tags, 50 for e-mail: the number itself passes, one more is refused in a sentence', () => {
    assert.equal(BULK_LIMIT, 200)
    assert.equal(BULK_EMAIL_LIMIT, 50)
    for (const kind of ['recruiter', 'tags'] as const) {
      assert.equal(limitSentence(kind, 200), null)
      assert.match(limitSentence(kind, 201) ?? '', /You chose 201 candidates\..*at most 200 candidates at a time\. Untick 1 and try again\./)
    }
    assert.equal(limitSentence('email', 50), null)
    assert.equal(limitSentence('email', 51), 'You chose 51 candidates. An e-mail can go to at most 50 candidates at a time. Untick 1 and try again.')
  })

  it('nobody ticked is refused too, and counts are said in words', () => {
    assert.equal(selectionSentence('email', 0), 'Tick at least one candidate first.')
    assert.equal(selectionSentence('email', 3), null)
    assert.equal(candidatesIn(1), '1 candidate')
    assert.equal(candidatesIn(3), '3 candidates')
  })

  it('the service itself never counts: the screen is the one place that refuses (a request carries what it is given)', async () => {
    answer = () => ({ body: envelope({ updated: 0, skipped: [] }) })
    const ids = Array.from({ length: 201 }, (_, index) => String(9000 + index))
    await recruitmentBulkService.assignRecruiter(ids, null)
    assert.equal((seen[0].body as { application_ids: number[] }).application_ids.length, 201)
  })

  it('application ids: whole positive numbers, in the order ticked, each once', () => {
    assert.deepEqual(applicationIdsOf(['5103', '5101', '5103']), [5103, 5101])
    assert.throws(() => applicationIdsOf(['1.5']), /could not be identified/)
  })
})

describe('a tag, with the server\'s rule and the server\'s words', () => {
  it('is trimmed, inner runs of white space become one space, and the capitals are kept', () => {
    assert.deepEqual(checkTag('  Strong fit  '), { ok: true, tag: 'Strong fit' })
    assert.deepEqual(checkTag('Strong   fit\n2027'), { ok: true, tag: 'Strong fit 2027' })
    assert.deepEqual(checkTag('Q1-2027 / west_wing & co.'), { ok: true, tag: 'Q1-2027 / west_wing & co.' })
  })

  it('letters of any script count, with their marks (a Gujarati vowel sign is a mark, not a letter)', () => {
    const gujarati = 'પરાગ શિક્ષક'
    assert.deepEqual(checkTag(gujarati), { ok: true, tag: gujarati })
    assert.equal(checkTag('Café 2027').ok, true)
  })

  it('1 to 40 characters: nothing, or only spaces, is refused; 40 passes; 41 is refused, with the first 40 shown', () => {
    assert.deepEqual(checkTag(''), { ok: false, message: 'A tag cannot be empty.' })
    assert.deepEqual(checkTag('    '), { ok: false, message: 'A tag cannot be empty.' })
    assert.equal(checkTag('a'.repeat(TAG_MAX)).ok, true)
    assert.deepEqual(checkTag('a'.repeat(TAG_MAX + 1)), { ok: false, message: `The tag "${'a'.repeat(40)}..." is longer than 40 characters.` })
  })

  it('letters, numbers, space and - _ / & . only: a mark outside them is refused in the server\'s words', () => {
    for (const bad of ['Hot!', 'a,b', 'x#1', '<b>', 'a;b', 'one@two', '100%']) {
      assert.deepEqual(checkTag(bad), { ok: false, message: `The tag "${bad}" can only contain letters, numbers, spaces and - _ / & .` }, JSON.stringify(bad))
    }
  })

  it('is one tag whatever its capitals', () => {
    assert.equal(sameTag('Strong fit', ' strong FIT '), true)
    assert.equal(sameTag('Strong fit', 'Hold'), false)
  })
})

describe('a failure, in words', () => {
  it('403 is a refusal, 422 carries its fields, 401 asks to sign in again', () => {
    const refused = describeBulkFailure(new ApiError('You do not have permission to perform this action.', 403), 'x')
    assert.equal(refused.kind, 'refused')
    assert.equal(refused.unsure, false)

    const rule = describeBulkFailure(new ApiError('The given data was invalid.', 422, { 'add.0': ['That tag is not allowed.'] }), 'x')
    assert.equal(rule.kind, 'rule')
    assert.deepEqual(rule.fields, { 'add.0': 'That tag is not allowed.' })
    assert.equal(rule.message, 'That tag is not allowed.')

    assert.equal(describeBulkFailure(new ApiError('Unauthenticated.', 401), 'x').kind, 'session')
  })

  it('a dropped connection and a 500 are "unsure" (the server may have acted); 429 and 409 are not, and 429 says to wait', () => {
    assert.equal(describeBulkFailure(new TypeError('Failed to fetch'), 'x').unsure, true)
    assert.equal(describeBulkFailure(new ApiError('Boom.', 500), 'x').unsure, true)
    const tooOften = describeBulkFailure(new ApiError('Too Many Attempts.', 429), 'x')
    assert.equal(tooOften.unsure, false)
    assert.equal(tooOften.message, TOO_OFTEN_SENTENCE)
    const notReady = describeBulkFailure(new ApiError('This needs a database update that has not been applied yet.', 409), 'x')
    assert.equal(notReady.unsure, false)
    assert.equal(notReady.message, 'This needs a database update that has not been applied yet.')
    assert.equal(describeBulkFailure(new Error('A chosen candidate could not be identified.'), 'x').unsure, false)
  })

  it('a refused answer inside a 200 (status 0) is a failure, with the server\'s sentence', async () => {
    answer = () => ({ body: { status: 0, message: 'Nothing could be done.', data: null } })
    await assert.rejects(() => recruitmentBulkService.assignRecruiter(['5101'], null), /Nothing could be done\./)
  })
})

describe('reading the recruiter and tags off an application row', () => {
  it('a row with the fields: the assigned recruiter by id and name, and the tags', () => {
    const read = readAssignment({ id: 1, recruiter_id: 7041, recruiter_name: ' Asha Rao ', tags: ['Strong fit', 'Hold'] })
    assert.deepEqual(read, { known: true, recruiterId: '7041', recruiterName: 'Asha Rao', tags: ['Strong fit', 'Hold'] })
  })

  it('a null recruiter_id is known and means nobody; a name with no id is not a recruiter', () => {
    assert.deepEqual(readAssignment({ recruiter_id: null, recruiter_name: 'Asha Rao', tags: [] }), { known: true, recruiterId: null, recruiterName: null, tags: [] })
    assert.equal(readAssignment({ recruiter_id: 0 }).recruiterId, null)
    assert.equal(readAssignment({ recruiter_id: '' }).recruiterId, null)
  })

  it('MISSING FIELDS map cleanly: no key is "not known", no tags is an empty list, a row that is not there is fine', () => {
    assert.deepEqual(readAssignment({ id: 1 }), { known: false, recruiterId: null, recruiterName: null, tags: [] })
    assert.deepEqual(readAssignment(undefined, null), { known: false, recruiterId: null, recruiterName: null, tags: [] })
    assert.deepEqual(readAssignment(), { known: false, recruiterId: null, recruiterName: null, tags: [] })
  })

  it('tags that are not a list of text are dropped, repeats by capitals are one, and the application row wins over the kanban row', () => {
    assert.deepEqual(readAssignment({ tags: 'Strong fit' }).tags, [])
    assert.deepEqual(readAssignment({ tags: ['A', ' a ', '', 3, null, 'B'] }).tags, ['A', 'B'])
    const merged = readAssignment({ recruiter_id: 7042, recruiter_name: 'Meera Shah', tags: ['From the list'] }, { recruiter_id: 7041, recruiter_name: 'Asha Rao', tags: ['From the board'] })
    assert.deepEqual(merged, { known: true, recruiterId: '7042', recruiterName: 'Meera Shah', tags: ['From the list'] })
    assert.deepEqual(readAssignment({ id: 1 }, { recruiter_id: 7041, recruiter_name: 'Asha Rao' }).recruiterId, '7041', 'a later row is used when the first has no such key')
  })
})
