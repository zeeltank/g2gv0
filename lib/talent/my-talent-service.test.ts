import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { w } from '../scaffolds/dom-test-kit'
import { ApiError } from '../../services/core/api-client'
import {
  MY_EXIT_REASONS,
  MY_TALENT_OFFLINE,
  MY_TALENT_SESSION_ENDED,
  describeMyTalentFailure,
  myTalentService,
} from '../../services/talent/me'
import { EXIT_INITIATED, ONBOARDING, SUMMARY, ok } from './my-talent-kit'

/**
 * The "My Talent" service, against a stand-in `fetch`: what it asks for, what it sends, and the words it makes of a failure.
 *
 * The rule that matters most here is the one in the file's own header: NO SUBJECT IS SENT. The tests read the real request and look for any way a caller could name
 * a person, rather than trusting that nobody added one.
 */

interface Seen {
  method: string
  path: string
  search: string
  body: unknown
  headers: Record<string, string>
}

let seen: Seen[] = []
let answer: (call: Seen) => { status?: number; body: unknown } = () => ({ body: ok(null) })
const original = globalThis.fetch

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
  answer = () => ({ body: ok(null) })
})

describe('the calls', () => {
  it('GET /me/talent/summary asks with the sign-in token and nothing that names a person', async () => {
    answer = () => ({ body: ok(SUMMARY) })
    const summary = await myTalentService.getSummary()

    assert.equal(seen.length, 1)
    assert.equal(seen[0].method, 'GET')
    assert.ok(seen[0].path.endsWith('/me/talent/summary'))
    assert.equal(seen[0].search, '', 'no query at all: no user_id, no employee_id, no sub_institute_id, and no token in the address')
    assert.equal(seen[0].headers.Authorization, 'Bearer test-token', 'the token goes in the header, where the server reads who is calling')
    assert.equal(summary.internal_jobs_open, 2)
    assert.equal(summary.onboarding?.has_journey, true)
  })

  it('fills in what the server left out, so a missing list is an empty list and not a crash', async () => {
    answer = () => ({ body: ok({ journey: ONBOARDING.journey }) })
    const onboarding = await myTalentService.getOnboarding()
    assert.deepEqual([onboarding?.stages, onboarding?.tasks, onboarding?.documents], [[], [], []])

    answer = () => ({ body: ok({ id: 1, status: 'initiated', can_withdraw: true }) })
    const exit = await myTalentService.getExit()
    assert.deepEqual(exit?.clearances, [])
    assert.equal(exit?.exit_interview_done, false)

    answer = () => ({ body: ok(null) })
    assert.equal((await myTalentService.getSummary()).internal_jobs_open, 0, 'an empty summary reads as zero jobs')
  })

  it('"no journey" and "no case" are answers: null, not an error', async () => {
    answer = () => ({ body: ok(null) })
    assert.equal(await myTalentService.getOnboarding(), null)
    assert.equal(await myTalentService.getExit(), null)
  })

  it('POST /me/talent/onboarding/tasks/{id}/complete names the task and sends an empty body', async () => {
    answer = () => ({ body: ok({ id: 4101 }, 'Task completed.') })
    const result = await myTalentService.completeTask(4101)

    assert.equal(seen[0].method, 'POST')
    assert.ok(seen[0].path.endsWith('/me/talent/onboarding/tasks/4101/complete'))
    assert.deepEqual(seen[0].body, {}, 'nothing about who is completing it: the token says')
    assert.equal(seen[0].search, '')
    assert.equal(result.message, 'Task completed.')
  })

  it('refuses to send a task id that is not a whole positive number', async () => {
    for (const bad of [0, -3, 1.5, Number.NaN]) {
      await assert.rejects(() => myTalentService.completeTask(bad), /could not be identified/)
    }
    assert.equal(seen.length, 0, 'no request left the browser')
  })

  it('POST /me/talent/exit/resign sends exactly the contract body, with the note trimmed', async () => {
    answer = () => ({ body: ok(EXIT_INITIATED) })
    const created = await myTalentService.resign({ last_working_day: '2027-01-31', exit_reason: 'Relocation', notes: '  Moving to Pune.  ' })

    assert.equal(seen[0].method, 'POST')
    assert.ok(seen[0].path.endsWith('/me/talent/exit/resign'))
    assert.deepEqual(seen[0].body, { last_working_day: '2027-01-31', exit_reason: 'Relocation', notes: 'Moving to Pune.' })
    assert.equal(seen[0].search, '')
    assert.equal(created?.can_withdraw, true)
  })

  it('leaves `notes` out when nothing was written', async () => {
    answer = () => ({ body: ok(EXIT_INITIATED) })
    await myTalentService.resign({ last_working_day: '2027-01-31', exit_reason: 'Relocation', notes: '   ' })
    await myTalentService.resign({ last_working_day: '2027-01-31', exit_reason: 'Relocation' })

    for (const call of seen) assert.deepEqual(Object.keys(call.body as object).sort(), ['exit_reason', 'last_working_day'])
  })

  it('POST /me/talent/exit/withdraw sends an empty body', async () => {
    answer = () => ({ body: ok({ ...EXIT_INITIATED, status: 'cancelled', can_withdraw: false }) })
    const after = await myTalentService.withdraw()

    assert.equal(seen[0].method, 'POST')
    assert.ok(seen[0].path.endsWith('/me/talent/exit/withdraw'))
    assert.deepEqual(seen[0].body, {})
    assert.equal(after?.status, 'cancelled')
  })

  it('treats a 200 that says it failed as a failure', async () => {
    answer = () => ({ body: { status: false, message: 'Nothing was changed.' } })
    await assert.rejects(() => myTalentService.getExit(), /Nothing was changed\./)
  })
})

describe('what a failure says', () => {
  const api = (status: number, message: string, errors?: Record<string, string[]>) => new ApiError(message, status, errors)

  it('a lost sign-in says to sign in again, whatever the server wrote', () => {
    const failure = describeMyTalentFailure(api(401, 'Token expired'), 'x')
    assert.equal(failure.kind, 'session')
    assert.equal(failure.message, MY_TALENT_SESSION_ENDED)
  })

  it('a refusal keeps the server\'s sentence and is told apart from a fault', () => {
    const failure = describeMyTalentFailure(api(403, 'You do not have permission to perform this action.'), 'x')
    assert.equal(failure.kind, 'refused')
    assert.match(failure.message, /do not have permission/)
  })

  it('a 404 uses the server\'s sentence, and the caller\'s own words when the server wrote none', () => {
    assert.equal(describeMyTalentFailure(api(404, 'That task is not yours.'), 'fallback').message, 'That task is not yours.')
    const generic = describeMyTalentFailure(api(404, 'API Error: 404 Not Found'), 'That task could not be found.')
    assert.equal(generic.kind, 'missing')
    assert.equal(generic.message, 'That task could not be found.')
  })

  it('a 422 says which rule, and which field it was about', () => {
    const own = describeMyTalentFailure(api(422, 'You already have an exit in progress.'), 'x')
    assert.equal(own.kind, 'rule')
    assert.equal(own.message, 'You already have an exit in progress.')

    const invalid = describeMyTalentFailure(api(422, 'The given data was invalid.', { last_working_day: ['The last working day must be today or later.'], exit_reason: ['The exit reason field is required.'] }), 'x')
    assert.equal(invalid.message, 'The last working day must be today or later.', 'the useless generic sentence gives way to the first real one')
    assert.deepEqual(invalid.fields, { last_working_day: 'The last working day must be today or later.', exit_reason: 'The exit reason field is required.' })
  })

  it('a 500 with no sentence of its own gets the caller\'s, and a dropped connection says so', () => {
    const fault = describeMyTalentFailure(api(500, 'API Error: 500 Internal Server Error'), 'Your onboarding could not be loaded.')
    assert.equal(fault.kind, 'fault')
    assert.equal(fault.message, 'Your onboarding could not be loaded.')

    const offline = describeMyTalentFailure(new TypeError('Failed to fetch'), 'x')
    assert.equal(offline.kind, 'network')
    assert.equal(offline.message, MY_TALENT_OFFLINE)
  })
})

describe('the reasons for resigning', () => {
  it('are the HR center\'s own list, minus the one an employee cannot choose', () => {
    const labels = MY_EXIT_REASONS.map((reason) => reason.label)
    assert.deepEqual(labels, ['Better Opportunity', 'Career Change', 'Personal Reasons', 'Relocation', 'Health Issues'])
    assert.ok(!labels.includes('Involuntary/Termination'))
    for (const reason of MY_EXIT_REASONS) assert.equal(reason.value, reason.label, 'HR stores and groups by this text')
  })

  // The back end holds the list (OffboardingController::filters). When it is checked out beside this repo, the two must not drift.
  const controller = join(process.cwd(), '..', 'hp_erp', 'app', 'Http', 'Controllers', 'Api', 'Offboarding', 'OffboardingController.php')
  it('are all still offered by the back end\'s own list', { skip: existsSync(controller) ? false : 'the back end is not checked out beside this repository' }, () => {
    const source = readFileSync(controller, 'utf8')
    const block = source.slice(source.indexOf("'reasons' => ["), source.indexOf("'exit_types' =>"))
    const listed = Array.from(block.matchAll(/'value' => '([^']+)'/g)).map((match) => match[1])
    assert.ok(listed.length >= 5, 'the back end\'s reasons were found')
    for (const reason of MY_EXIT_REASONS) assert.ok(listed.includes(reason.value), `${reason.value} is in the back end's list`)
  })
})
